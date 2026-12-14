import * as E from "fp-ts/Either";
import { pipe } from "fp-ts/function";
import * as TE from "fp-ts/TaskEither";
import { IResponseType } from "@pagopa/ts-commons/lib/requests";
import { MaxRetries } from "@pagopa/ts-commons/lib/tasks";
import {
  Client as WalletClient,
  createClient as createWalletClient
} from "../../../../generated/definitions/webview-payment-wallet/client";
import { WalletId } from "../../../../generated/definitions/webview-payment-wallet/WalletId";
import { getConfigOrThrow } from "../../../config";
import { OrderId } from "../../../../generated/definitions/webview-payment-wallet/OrderId";
import config from "../config";
import { ErrorsType } from "../../errors/errorsModel";
import { ErrorReason } from "../../errors/errorReason";
import { OUTCOME_ROUTE } from "../../../routes/models/routeModel";
import { SessionWalletCreateResponse } from "../../../../generated/definitions/webview-payment-wallet/SessionWalletCreateResponse";
import { WalletVerifyRequestsResponse } from "../../../../generated/definitions/webview-payment-wallet/WalletVerifyRequestsResponse";
import api from "..";
import { SessionWalletRetrieveResponse } from "../../../../generated/definitions/webview-payment-wallet/SessionWalletRetrieveResponse";
import { BundleOption } from "../../../../generated/definitions/webview-payment-wallet/BundleOption";
import { SessionInputData } from "../../../../generated/definitions/webview-payment-wallet/SessionInputData";

const {
  WALLET_CONFIG_API_ENV,
  WALLET_CONFIG_API_HOST,
  WALLET_CONFIG_API_BASEPATH
} = getConfigOrThrow();

/** this works in conjunction with the proxy server for the local development environment
 *  see the .proxyrc.js file
 */
const baseUrl = WALLET_CONFIG_API_ENV === "DEV" ? "" : WALLET_CONFIG_API_HOST;

const apiWalletClientWithoutPolling: WalletClient = createWalletClient({
  baseUrl,
  basePath: WALLET_CONFIG_API_BASEPATH,
  fetchApi: config.fetchWithTimeout
});

/**
 * Wallet client that remembers the HTTP status of the last response. The
 * generated client parses the body before returning it, so a body that is not
 * JSON (e.g. an empty 401 or 500 from the gateway) makes it reject without the
 * status: keeping it here avoids taking a received response for a network error.
 */
const walletClientTrackingStatus = (fetchApi: typeof fetch) => {
  const tracked: { status?: number } = {};
  const client = createWalletClient({
    baseUrl,
    basePath: WALLET_CONFIG_API_BASEPATH,
    fetchApi: async (input, init) => {
      const response = await fetchApi(input, init);
      // eslint-disable-next-line functional/immutable-data
      tracked.status = response.status;
      return response;
    }
  });
  return { client, tracked };
};

/**
 * Error of the NPG session creation: the reason sent to IO and the outcome
 * to redirect with (14 "Invalid session" on 401, generic error otherwise).
 */
export interface SessionWalletError {
  reason: ErrorReason;
  outcome: OUTCOME_ROUTE;
}

const sessionWalletError = (
  reason: ErrorReason,
  outcome: OUTCOME_ROUTE = OUTCOME_ROUTE.GENERIC_ERROR
): SessionWalletError => ({ reason, outcome });

// No response: timeout or network. A 200 that cannot be read: decode error.
// Any other status: HTTP error, with outcome 14 on 401.
const toSessionWalletError = (status?: number): SessionWalletError => {
  if (status === undefined) {
    return sessionWalletError(ErrorReason.SESSION_TIMEOUT_OR_NETWORK);
  }
  if (status === 200) {
    return sessionWalletError(ErrorReason.SESSION_DECODE_ERROR);
  }
  return sessionWalletError(
    ErrorReason.SESSION_HTTP_ERROR,
    status === 401 ? OUTCOME_ROUTE.AUTH_ERROR : OUTCOME_ROUTE.GENERIC_ERROR
  );
};

const createSessionWallet =
  (fetchApi: typeof fetch) =>
  (
    bearerAuth: string,
    walletId: WalletId,
    body: SessionInputData
  ): Promise<E.Either<SessionWalletError, SessionWalletCreateResponse>> => {
    const { client, tracked } = walletClientTrackingStatus(fetchApi);
    const toError = () => toSessionWalletError(tracked.status);
    return pipe(
      TE.tryCatch(
        () => client.createSessionWallet({ walletId, bearerAuth, body }),
        toError
      ),
      TE.chainEitherKW(E.mapLeft(toError)),
      TE.chainW((res) =>
        res.status === 200 ? TE.right(res.value) : TE.left(toError())
      )
    )();
  };

const validations =
  (client: WalletClient) =>
  async (
    bearerAuth: string,
    orderId: string,
    walletId: WalletId
  ): Promise<E.Either<ErrorsType, WalletVerifyRequestsResponse>> =>
    api.utils.validateApi(
      () =>
        client.postWalletValidations({
          orderId,
          bearerAuth,
          walletId
        }),
      (response) =>
        api.utils.matchApiStatus(
          response as IResponseType<
            number,
            SessionWalletCreateResponse,
            string
          >,
          () =>
            pipe(
              response.value,
              WalletVerifyRequestsResponse.decode,
              E.match(
                () => E.left(ErrorsType.GENERIC_ERROR),
                (decoded) => E.right(decoded)
              )
            )
        )
    );

/**
 * Polling condition: retry only a valid outcome that is not final yet. Any
 * other response (HTTP error, unreadable body, final outcome) ends the polling
 * and is classified by getSessionWallet.
 */
export const isOutcomePending = async (r: Response): Promise<boolean> => {
  if (r.status !== 200) {
    return false;
  }
  try {
    return pipe(
      // clone: the body of a Response can be read only once
      SessionWalletRetrieveResponse.decode(await r.clone().json()),
      E.exists(({ isFinalOutcome }) => !isFinalOutcome)
    );
  } catch {
    return false;
  }
};

const toOutcomeError = (status?: number, e?: unknown): ErrorReason => {
  // the polling fetch rejects with "max-retries" when it never gets a final outcome
  if (e === MaxRetries) {
    return ErrorReason.MAX_RETRIES_REACHED;
  }
  if (status === undefined) {
    return ErrorReason.OUTCOME_TIMEOUT_OR_NETWORK;
  }
  return status === 200
    ? ErrorReason.OUTCOME_DECODE_ERROR
    : ErrorReason.OUTCOME_HTTP_ERROR;
};

const getSessionWallet =
  (fetchApi: typeof fetch) =>
  (
    walletId: WalletId,
    orderId: OrderId,
    bearerAuth: string
  ): Promise<E.Either<ErrorReason, SessionWalletRetrieveResponse>> => {
    const { client, tracked } = walletClientTrackingStatus(fetchApi);
    return pipe(
      TE.tryCatch(
        () => client.getSessionWallet({ bearerAuth, walletId, orderId }),
        (e) => toOutcomeError(tracked.status, e)
      ),
      TE.chainEitherKW(E.mapLeft(() => toOutcomeError(tracked.status))),
      TE.chainW((res) =>
        res.status === 200
          ? TE.right(res.value)
          : TE.left(toOutcomeError(res.status))
      )
    )();
  };

const getPspsForWallet =
  (client: WalletClient) => async (walletId: string, walletToken: string) =>
    api.utils.validateApi(
      () => client.getPspsForWallet({ walletId, bearerAuth: walletToken }),
      (response) =>
        api.utils.matchApiStatus(response, () =>
          pipe(
            response.value,
            BundleOption.decode,
            E.match(
              () => E.left(ErrorsType.GENERIC_ERROR),
              (decoded) => E.right(decoded)
            )
          )
        )
    );

export default {
  /**
   *  returns fields when the method is credit cards
   *  returns redirect url when method is apm
   */
  createSessionWallet: createSessionWallet(config.fetchWithTimeout),
  validations: validations(apiWalletClientWithoutPolling),
  getSessionWallet: getSessionWallet(config.retryingFetch(isOutcomePending)),
  getPspsForWallet: getPspsForWallet(apiWalletClientWithoutPolling)
};
