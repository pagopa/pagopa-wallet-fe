/* eslint-disable functional/immutable-data */
import * as E from "fp-ts/Either";
import * as TE from "fp-ts/TaskEither";
import { MaxRetries, TransientError } from "@pagopa/ts-commons/lib/tasks";
import { retryLogicOnPromisePredicate } from "../api/config";
import pm from "../api/pm";
import npg, { isOutcomePending } from "../api/npg";
import { ErrorsType } from "../errors/errorsModel";
import { ErrorReason } from "../errors/errorReason";
import {
  walletRequest,
  sessionToken,
  idWallet,
  walletResponseBody,
  bpayListItems,
  walletItems,
  getSessionWalletResponseBody,
  orderId,
  walletId,
  getSessionWalletResponse,
  getPspsForWalletResponse,
  getPspsForWalletResponseBody
} from "../testUtils";
import "jest-location-mock";
import "whatwg-fetch";

// This is because I want test without the retry functionality
jest.mock("../api/config", () => {
  const originalModule = jest.requireActual("../api/config");
  return {
    __esModule: true,
    ...originalModule,
    default: {
      ...originalModule.default,
      retryingFetch: jest.fn(
        () => (input: RequestInfo | URL, init?: RequestInit) =>
          fetch(input, init)
      )
    }
  };
});

describe("Credit Card: add to the wallet", () => {
  it("Returns a generic error when the promise reject", async () => {
    global.fetch = jest.fn(() => Promise.reject());
    const result = await pm.creditCard.addWallet(sessionToken, walletRequest);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });

  it("Returns a generic error on status code 5xx", async () => {
    const response = new Response(null, { status: 500 });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.creditCard.addWallet(sessionToken, walletRequest);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });

  it("Changes the location with outcome 1 on status code 4xx", async () => {
    const response = new Response(null, { status: 404 });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.creditCard.addWallet(sessionToken, walletRequest);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
    expect(global.location.href).toContain("outcome=1");
  });

  it("Changes the location with outcome 14 on status code 401", async () => {
    const response = new Response(null, { status: 401 });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.creditCard.addWallet(sessionToken, walletRequest);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
    expect(global.location.href).toContain("outcome=14");
  });

  it("Returns a generic error when the idWallet is missing", async () => {
    const response = new Response(
      JSON.stringify({ data: { idWallet: undefined } }),
      {
        status: 200
      }
    );
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.creditCard.addWallet(sessionToken, walletRequest);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });

  it("Returns the idWallet on 2xx status code", async () => {
    const response = new Response(walletResponseBody, {
      status: 200
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.creditCard.addWallet(sessionToken, walletRequest);
    expect(result).toEqual(E.right(idWallet));
  });
});

describe("Bancomat Pay: getting the list", () => {
  it("Returns a generic error when the promise reject", async () => {
    global.fetch = jest.fn(() => Promise.reject());
    const result = await pm.bPay.getList(sessionToken);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });

  it("Returns a generic error on status code 5xx", async () => {
    const response = new Response(null, { status: 500 });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.bPay.getList(sessionToken);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });

  it("Changes the location with outcome 14 on status code 401", async () => {
    const response = new Response(JSON.stringify({}), {
      status: 401
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.bPay.getList(sessionToken);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
    expect(global.location.href).toContain("outcome=14");
  });

  it("Changes the location with outcome 1 on status code 4xx", async () => {
    const response = new Response(JSON.stringify({}), {
      status: 404
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.bPay.getList(sessionToken);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
    expect(global.location.href).toContain("outcome=1");
  });

  it("should fails when http !== 200", async () => {
    const response = new Response(JSON.stringify({ data: bpayListItems }), {
      status: 201
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.bPay.getList(sessionToken);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });

  it("should return E.right with empty array when http === 200 but no bpay item", async () => {
    const response = new Response(JSON.stringify({ data: [] }), {
      status: 200
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.bPay.getList(sessionToken);
    expect(result).toEqual(E.right([]));
  });

  it("should fails when http === 200 but no data", async () => {
    const response = new Response(JSON.stringify({}), {
      status: 200
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.bPay.getList(sessionToken);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });

  it("should success when http === 200 and data", async () => {
    const response = new Response(JSON.stringify({ data: bpayListItems }), {
      status: 200
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.bPay.getList(sessionToken);
    expect(result).toEqual(E.right(bpayListItems));
  });
});

describe("Bancomat Pay: add wallet", () => {
  it("Returns a generic error when the promise reject", async () => {
    global.fetch = jest.fn(() => Promise.reject());
    const result = await pm.bPay.addWallet(sessionToken, bpayListItems);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });

  it("Returns a generic error on status code 5xx", async () => {
    const response = new Response(null, { status: 500 });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.bPay.addWallet(sessionToken, bpayListItems);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });

  it("Changes the location with outcome 14 on status code 401", async () => {
    const response = new Response(JSON.stringify({}), {
      status: 401
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.bPay.addWallet(sessionToken, bpayListItems);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
    expect(global.location.href).toContain("outcome=14");
  });

  it("Changes the location with outcome 1 on status code 4xx", async () => {
    const response = new Response(JSON.stringify({}), {
      status: 404
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.bPay.addWallet(sessionToken, bpayListItems);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
    expect(global.location.href).toContain("outcome=1");
  });

  it("should fails when http === 200 but no data", async () => {
    const response = new Response(JSON.stringify({}), {
      status: 200
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.bPay.addWallet(sessionToken, bpayListItems);
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });

  it("should success when http === 200", async () => {
    const response = new Response(JSON.stringify(walletItems), { status: 200 });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await pm.bPay.addWallet(sessionToken, bpayListItems);
    expect(result).toEqual(E.right(walletItems.data));
  });
});

describe("NPG Credit Card: getSessionWallet", () => {
  it("Return an instance of Task.right cointaing the response", async () => {
    const response = new Response(getSessionWalletResponseBody, {
      status: 200
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await npg.getSessionWallet(walletId, orderId, "1234");

    expect(result).toEqual(E.right(getSessionWalletResponse));
  });

  it("Returns OUTCOME_TIMEOUT_OR_NETWORK when the promise rejects", async () => {
    global.fetch = jest.fn(() => Promise.reject());
    const result = await npg.getSessionWallet(walletId, orderId, "1234");

    expect(result).toEqual(E.left(ErrorReason.OUTCOME_TIMEOUT_OR_NETWORK));
  });

  it("Returns MAX_RETRIES_REACHED when the polling never gets a final outcome", async () => {
    global.fetch = jest.fn(() => Promise.reject(MaxRetries));
    const result = await npg.getSessionWallet(walletId, orderId, "1234");

    expect(result).toEqual(E.left(ErrorReason.MAX_RETRIES_REACHED));
  });

  it("Returns OUTCOME_DECODE_ERROR when the response is not conform", async () => {
    const response = new Response(JSON.stringify({ orderId: 1 }), {
      status: 200
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await npg.getSessionWallet(walletId, orderId, "1234");

    expect(result).toEqual(E.left(ErrorReason.OUTCOME_DECODE_ERROR));
  });

  it.each([401, 404, 500])(
    "Returns OUTCOME_HTTP_ERROR without redirecting on status code %s",
    async (status) => {
      window.location.assign("http://localhost/");
      const response = new Response(JSON.stringify({}), { status });
      global.fetch = jest.fn(() => Promise.resolve(response));
      const result = await npg.getSessionWallet(walletId, orderId, "1234");

      expect(result).toEqual(E.left(ErrorReason.OUTCOME_HTTP_ERROR));
      expect(global.location.href).toBe("http://localhost/");
    }
  );
});

describe("NPG Credit Card: getSessionWallet with a body that is not JSON", () => {
  it("Returns OUTCOME_HTTP_ERROR, not a network error, on a 500", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve(new Response(null, { status: 500 }))
    );
    const result = await npg.getSessionWallet(walletId, orderId, "1234");

    expect(result).toEqual(E.left(ErrorReason.OUTCOME_HTTP_ERROR));
  });

  it("Returns OUTCOME_DECODE_ERROR on a 200", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve(new Response("not json", { status: 200 }))
    );
    const result = await npg.getSessionWallet(walletId, orderId, "1234");

    expect(result).toEqual(E.left(ErrorReason.OUTCOME_DECODE_ERROR));
  });
});

describe("isOutcomePending: polling condition of getSessionWallet", () => {
  const pending = JSON.stringify({
    ...getSessionWalletResponse,
    isFinalOutcome: false
  });

  it("Is true only for a valid outcome that is not final yet", async () => {
    expect(await isOutcomePending(new Response(pending, { status: 200 }))).toBe(
      true
    );
  });

  it.each([
    ["a final outcome", getSessionWalletResponseBody, 200],
    ["a body not conform", JSON.stringify({ orderId: 1 }), 200],
    ["a body that is not JSON", "not json", 200],
    ["a 401, even with a pending body", pending, 401],
    ["a 404, even with a pending body", pending, 404],
    ["a 500, even with a pending body", pending, 500]
  ])("Is false for %s", async (_, body, status) => {
    expect(await isOutcomePending(new Response(body, { status }))).toBe(false);
  });
});

describe("getSessionWallet polling through the retrying fetch", () => {
  const { retryingFetch } = jest.requireActual("../api/config").default;
  const pending = JSON.stringify({
    ...getSessionWalletResponse,
    isFinalOutcome: false
  });
  const poll = () =>
    retryingFetch(isOutcomePending, 1)("http://localhost/outcome");

  it("Retries a pending outcome until it is final", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(new Response(pending, { status: 200 }))
      .mockResolvedValueOnce(
        new Response(getSessionWalletResponseBody, { status: 200 })
      );

    const response = await poll();

    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(await response.json()).toEqual(getSessionWalletResponse);
  });

  it.each([
    ["an HTTP error", null, 500],
    ["a body that is not JSON", "not json", 200],
    ["a body not conform", JSON.stringify({ orderId: 1 }), 200]
  ])("Stops at once on %s", async (_, body, status) => {
    global.fetch = jest.fn(() =>
      Promise.resolve(new Response(body, { status }))
    );

    const response = await poll();

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(status);
  });
});

describe("NPG apm: getPspsForPaymentMethod", () => {
  it("Return an instance of Task.right cointaing the response", async () => {
    const response = new Response(getPspsForWalletResponseBody, {
      status: 200
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await npg.getPspsForWallet(walletId, sessionToken);

    expect(result).toEqual(E.right(getPspsForWalletResponse));
  });

  it("Return an instance of Task.left with the error", async () => {
    global.fetch = jest.fn(() => Promise.reject());
    const result = await npg.getPspsForWallet(walletId, sessionToken);

    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });
});

describe("retryLogicOnPromisePredicate", () => {
  const mockResponse = new Response("mock", { status: 200 });
  const mockTask: TE.TaskEither<Error | "transient", Response> =
    TE.right(mockResponse);
  const mockRetryLogic = (
    t: TE.TaskEither<Error | "transient", Response>
  ): TE.TaskEither<Error | "max-retries" | "retry-aborted", Response> =>
    t as unknown as TE.TaskEither<
      Error | "max-retries" | "retry-aborted",
      Response
    >;

  it("should return Left(TransientError) when the predicate returns true", async () => {
    const predicateReturnsTrue = (_: Response) => Promise.resolve(true);
    const testFunc = retryLogicOnPromisePredicate(
      predicateReturnsTrue,
      mockRetryLogic
    );
    const result = await testFunc(mockTask)();

    // eslint-disable-next-line no-underscore-dangle
    expect(result._tag).toBe("Left");
    // eslint-disable-next-line no-underscore-dangle
    if (result._tag === "Left") {
      expect(result.left).toBe(TransientError);
    }
  });

  it("should return Right(mockResponse) when the predicate returns false", async () => {
    const predicateReturnsFalse = (_: Response) => Promise.resolve(false);
    const testFunc = retryLogicOnPromisePredicate(
      predicateReturnsFalse,
      mockRetryLogic
    );
    const result = await testFunc(mockTask)();

    // eslint-disable-next-line no-underscore-dangle
    expect(result._tag).toBe("Right");
    // eslint-disable-next-line no-underscore-dangle
    if (result._tag === "Right") {
      expect(result.right).toBe(mockResponse);
    }
  });
});
