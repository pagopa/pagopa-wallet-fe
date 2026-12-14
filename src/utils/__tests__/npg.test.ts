/* eslint-disable functional/immutable-data */
import * as E from "fp-ts/Either";
import "jest-location-mock";
import "whatwg-fetch";
import { ErrorsType } from "../errors/errorsModel";
import { ErrorReason } from "../errors/errorReason";
import { OUTCOME_ROUTE } from "../../routes/models/routeModel";
import {
  npgSessionFieldsResponse,
  npgSessionFieldsResponseBody,
  orderId,
  sessionToken,
  walletId,
  walletValidationsResponse,
  walletValidationsResponseBody
} from "../testUtils";
import utils from "../";
import { SessionInputDataTypeCardsEnum } from "../../../generated/definitions/webview-payment-wallet/SessionInputDataTypeCards";

describe("NPG: get form fields", () => {
  const body = { paymentMethodType: SessionInputDataTypeCardsEnum.cards };
  const createSession = () =>
    utils.api.npg.createSessionWallet(sessionToken, walletId, body);
  const mockResponse = (responseBody: string | null, status: number) => {
    global.fetch = jest.fn(() =>
      Promise.resolve(new Response(responseBody, { status }))
    );
  };

  beforeEach(() => {
    window.location.assign("http://localhost/");
  });

  it("Returns SESSION_TIMEOUT_OR_NETWORK when the promise rejects", async () => {
    global.fetch = jest.fn(() => Promise.reject());
    expect(await createSession()).toEqual(
      E.left({
        reason: ErrorReason.SESSION_TIMEOUT_OR_NETWORK,
        outcome: OUTCOME_ROUTE.GENERIC_ERROR
      })
    );
  });

  it("Returns SESSION_HTTP_ERROR, not a network error, on a 500 whose body is not JSON", async () => {
    mockResponse(null, 500);
    expect(await createSession()).toEqual(
      E.left({
        reason: ErrorReason.SESSION_HTTP_ERROR,
        outcome: OUTCOME_ROUTE.GENERIC_ERROR
      })
    );
  });

  it("Returns SESSION_HTTP_ERROR with outcome 14 on a 401 whose body is not JSON", async () => {
    mockResponse(null, 401);
    expect(await createSession()).toEqual(
      E.left({
        reason: ErrorReason.SESSION_HTTP_ERROR,
        outcome: OUTCOME_ROUTE.AUTH_ERROR
      })
    );
  });

  it("Returns SESSION_DECODE_ERROR on a 200 whose body is not JSON", async () => {
    mockResponse("not json", 200);
    expect(await createSession()).toEqual(
      E.left({
        reason: ErrorReason.SESSION_DECODE_ERROR,
        outcome: OUTCOME_ROUTE.GENERIC_ERROR
      })
    );
  });

  it.each([400, 404, 500, 502])(
    "Returns SESSION_HTTP_ERROR with outcome 1 on status code %s",
    async (status) => {
      mockResponse(JSON.stringify({}), status);
      expect(await createSession()).toEqual(
        E.left({
          reason: ErrorReason.SESSION_HTTP_ERROR,
          outcome: OUTCOME_ROUTE.GENERIC_ERROR
        })
      );
    }
  );

  it("Returns SESSION_HTTP_ERROR with outcome 14 on status code 401", async () => {
    mockResponse(JSON.stringify({}), 401);
    expect(await createSession()).toEqual(
      E.left({
        reason: ErrorReason.SESSION_HTTP_ERROR,
        outcome: OUTCOME_ROUTE.AUTH_ERROR
      })
    );
  });

  it("Returns SESSION_HTTP_ERROR on a status code not in the spec", async () => {
    mockResponse(JSON.stringify({}), 418);
    expect(await createSession()).toEqual(
      E.left({
        reason: ErrorReason.SESSION_HTTP_ERROR,
        outcome: OUTCOME_ROUTE.GENERIC_ERROR
      })
    );
  });

  it("Does not redirect on error: the caller does it with the reason", async () => {
    mockResponse(JSON.stringify({}), 404);
    await createSession();
    expect(global.location.href).toBe("http://localhost/");
  });

  it("Return npgSessionFieldsResponse on status code 200", async () => {
    mockResponse(npgSessionFieldsResponseBody, 200);
    expect(await createSession()).toEqual(E.right(npgSessionFieldsResponse));
  });

  it.each([
    [{ orderId: "123" }],
    [{ orderId: "123", cardFormFields: [] }],
    [
      {
        orderId: "123",
        cardFormFields: [
          {
            type: "TEXT",
            class: "CARD_FIELD",
            id: "CARDHOLDER_NAME",
            src: "https://stg-ta.nexigroup.com/phoenix-0.0/v3/?id=CARDHOLDER_NAME&lang=ITA&correlationid=2ebf3248-2967-4c26-aeb6-4ed8e044ae84&sessionid=iMPAbSadjGtfiSLLiQ77qg%3D%3D&placeholder=Y"
          }
        ]
      }
    ],
    [{ orderId: "123", cardFormFields: [{}, {}, {}, {}] }]
  ])(
    "Returns SESSION_DECODE_ERROR when the response is not conform: case %#",
    async (responseBody) => {
      mockResponse(JSON.stringify(responseBody), 200);
      expect(await createSession()).toEqual(
        E.left({
          reason: ErrorReason.SESSION_DECODE_ERROR,
          outcome: OUTCOME_ROUTE.GENERIC_ERROR
        })
      );
    }
  );
});

describe("NPG: validate card fields", () => {
  it("Returns a generic error when the promise reject", async () => {
    global.fetch = jest.fn(() => Promise.reject());
    const result = await utils.api.npg.validations(
      sessionToken,
      walletId,
      orderId
    );
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });

  it("Returns a generic error on status code 5xx", async () => {
    const response = new Response(null, { status: 500 });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await utils.api.npg.validations(
      sessionToken,
      walletId,
      orderId
    );
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
  });

  it("Changes the location with outcome 1 on status code 4xx", async () => {
    const response = new Response(JSON.stringify({}), {
      status: 404
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await utils.api.npg.validations(
      sessionToken,
      walletId,
      orderId
    );
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
    expect(global.location.href).toContain("outcome=1");
  });

  // This can't work for now. The api client should define 401 as a valid status code
  it.skip("Changes the location with outcome 1 on status code 4xx", async () => {
    const response = new Response(JSON.stringify({}), {
      status: 401
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await utils.api.npg.validations(
      sessionToken,
      walletId,
      orderId
    );
    expect(result).toEqual(E.left(ErrorsType.GENERIC_ERROR));
    expect(global.location.href).toContain("outcome=14");
  });

  it("Returns walletValidationsResponse on status code 200", async () => {
    const response = new Response(walletValidationsResponseBody, {
      status: 200
    });
    global.fetch = jest.fn(() => Promise.resolve(response));
    const result = await utils.api.npg.validations(
      sessionToken,
      walletId,
      orderId
    );
    expect(result).toEqual(E.right(walletValidationsResponse));
  });
});
