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

const apiWalletClientWithPolling = (
  condition: (r: Response) => Promise<boolean>
): WalletClient =>
  createWalletClient({
    baseUrl,
    fetchApi: config.retryingFetch(condition),
    basePath: WALLET_CONFIG_API_BASEPATH
  });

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

const createSessionWallet =
  (client: WalletClient) =>
  (
    bearerAuth: string,
    walletId: WalletId,
    body: SessionInputData
  ): Promise<E.Either<SessionWalletError, SessionWalletCreateResponse>> =>
    pipe(
      TE.tryCatch(
        () => client.createSessionWallet({ walletId, bearerAuth, body }),
        () => sessionWalletError(ErrorReason.SESSION_TIMEOUT_OR_NETWORK)
      ),
      TE.chainEitherKW(
        E.mapLeft(() => sessionWalletError(ErrorReason.SESSION_DECODE_ERROR))
      ),
      TE.chainW((res) =>
        res.status === 200
          ? TE.right(res.value)
          : TE.left(
              sessionWalletError(
                ErrorReason.SESSION_HTTP_ERROR,
                res.status === 401
                  ? OUTCOME_ROUTE.AUTH_ERROR
                  : OUTCOME_ROUTE.GENERIC_ERROR
              )
            )
      )
    )();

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

const getSessionWallet =
  (client: WalletClient) =>
  (
    walletId: WalletId,
    orderId: OrderId,
    bearerAuth: string
  ): Promise<E.Either<ErrorReason, SessionWalletRetrieveResponse>> =>
    pipe(
      TE.tryCatch(
        () => client.getSessionWallet({ bearerAuth, walletId, orderId }),
        // the polling fetch rejects with "max-retries" when it never gets a final outcome
        (e) =>
          e === MaxRetries
            ? ErrorReason.MAX_RETRIES_REACHED
            : ErrorReason.OUTCOME_TIMEOUT_OR_NETWORK
      ),
      TE.chainEitherKW(E.mapLeft(() => ErrorReason.OUTCOME_DECODE_ERROR)),
      TE.chainW((res) =>
        res.status === 200
          ? TE.right(res.value)
          : TE.left(ErrorReason.OUTCOME_HTTP_ERROR)
      )
    )();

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
  createSessionWallet: createSessionWallet(apiWalletClientWithoutPolling),
  validations: validations(apiWalletClientWithoutPolling),
  getSessionWallet: getSessionWallet(
    apiWalletClientWithPolling(async (r) => {
      const { isFinalOutcome } = (await r
        .clone() // this is becuase you only can consume Response.json() once
        .json()) as SessionWalletRetrieveResponse;
      return r.status !== 200 || !isFinalOutcome;
    })
  ),
  getPspsForWallet: getPspsForWallet(apiWalletClientWithoutPolling)
};
