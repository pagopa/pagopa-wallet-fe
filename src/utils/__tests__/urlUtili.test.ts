/* eslint-disable functional/immutable-data */
import { getConfigOrThrow } from "../../config";
import { OUTCOME_ROUTE, ROUTE_FRAGMENT } from "../../routes/models/routeModel";
import urlUtils from "../../utils/urlUtilities";
import "jest-location-mock";

const {
  getFragments,
  redirectWithOutcome,
  redirectForPaymentWithContextualOnboarding
} = urlUtils;
const {
  WALLET_CONFIG_API_HOST: API_HOST,
  WALLET_OUTCOME_API_BASEPATH: WALLET_OUTCOME_BASEPATH
} = getConfigOrThrow();

describe("getFragments function utility", () => {
  it("Should return all the params value correctly", () => {
    window.location.href =
      "https://localhost:1234#sessionToken=test&walletId=111";
    expect(
      getFragments(ROUTE_FRAGMENT.SESSION_TOKEN, ROUTE_FRAGMENT.WALLET_ID)
    ).toEqual({ sessionToken: "test", walletId: "111" });
  });

  it("Should the params with empty strings values if not found", () => {
    window.location.href = "https://localhost:1234#walletId=111";
    expect(
      getFragments(ROUTE_FRAGMENT.SESSION_TOKEN, ROUTE_FRAGMENT.WALLET_ID)
    ).toEqual({ sessionToken: "", walletId: "111" });
  });
});

describe("redirectWithOutcome function utility", () => {
  it("Should redirect to the correct url and correct outcome", () => {
    redirectWithOutcome(OUTCOME_ROUTE.GENERIC_ERROR);
    expect(global.location.href).toContain("outcome=1");
    redirectWithOutcome(OUTCOME_ROUTE.AUTH_ERROR);
    expect(global.location.href).toContain("outcome=14");
    redirectWithOutcome(OUTCOME_ROUTE.CONFLICT);
    expect(global.location.href).toContain("outcome=15");
    redirectWithOutcome(OUTCOME_ROUTE.SUCCESS);
    expect(global.location.href).toContain("outcome=0");
    expect(global.location.href).not.toContain("walletId");
    redirectWithOutcome(OUTCOME_ROUTE.SUCCESS, "12345");
    expect(global.location.href).toContain("outcome=0&walletId=12345");
    redirectWithOutcome(OUTCOME_ROUTE.SUCCESS, 12345);
    expect(global.location.href).toContain(
      "outcome=0&walletId=00000000-0000-4000-0000-000000003039"
    );
    redirectWithOutcome(OUTCOME_ROUTE.SUCCESS, undefined);
    expect(global.location.href).not.toContain("walletId");
    expect(global.location.href).toContain("outcome=0");
  });
});

describe("redirectToIoAppForPayment function utility", () => {
  describe("redirectForPaymentWithContextualOnboarding function utility", () => {
    it("Should redirect to the correct url", () => {
      redirectForPaymentWithContextualOnboarding(
        "walletId",
        OUTCOME_ROUTE.GENERIC_ERROR,
        "transactionId"
      );
      expect(global.location.href).toBe(
        `${API_HOST}${WALLET_OUTCOME_BASEPATH}/wallets/contextual-onboard/outcomes?outcome=1&walletId=walletId&transactionId=transactionId`
      );
      redirectForPaymentWithContextualOnboarding(
        "walletId",
        OUTCOME_ROUTE.SUCCESS,
        "transactionId"
      );
      expect(global.location.href).toBe(
        `${API_HOST}${WALLET_OUTCOME_BASEPATH}/wallets/contextual-onboard/outcomes?outcome=0&walletId=walletId&transactionId=transactionId`
      );
    });
  });
});

describe("KO redirect error details", () => {
  const outcomesUrl = `${API_HOST}${WALLET_OUTCOME_BASEPATH}/wallets/outcomes`;
  const contextualUrl = `${API_HOST}${WALLET_OUTCOME_BASEPATH}/wallets/contextual-onboard/outcomes`;

  it("Appends the reason at the end of the outcomes url", () => {
    redirectWithOutcome(OUTCOME_ROUTE.GENERIC_ERROR, undefined, {
      reason: "SESSION_HTTP_ERROR"
    });
    expect(global.location.href).toBe(
      `${outcomesUrl}?outcome=1&reason=SESSION_HTTP_ERROR`
    );
  });

  it("Appends the details after the walletId", () => {
    redirectWithOutcome(OUTCOME_ROUTE.AUTH_ERROR, "12345", {
      reason: "SESSION_HTTP_ERROR",
      correlationId: "corr-id",
      rptId: "rpt-id"
    });
    expect(global.location.href).toBe(
      `${outcomesUrl}?outcome=14&walletId=12345&reason=SESSION_HTTP_ERROR&correlationId=corr-id&rptId=rpt-id`
    );
  });

  it("Appends the details after the transactionId on the contextual url", () => {
    redirectForPaymentWithContextualOnboarding(
      "walletId",
      OUTCOME_ROUTE.GENERIC_ERROR,
      "transactionId",
      { reason: "SDK_LOAD_ERROR" }
    );
    expect(global.location.href).toBe(
      `${contextualUrl}?outcome=1&walletId=walletId&transactionId=transactionId&reason=SDK_LOAD_ERROR`
    );
  });

  it("Encodes the values", () => {
    redirectWithOutcome(OUTCOME_ROUTE.GENERIC_ERROR, undefined, {
      reason: "MISSING_ORDER_ID,MISSING_SESSION_TOKEN",
      correlationId: "a b&c"
    });
    const { searchParams } = new URL(global.location.href);
    expect(global.location.href).toContain(
      "reason=MISSING_ORDER_ID%2CMISSING_SESSION_TOKEN&correlationId=a+b%26c"
    );
    expect(searchParams.get("reason")).toBe(
      "MISSING_ORDER_ID,MISSING_SESSION_TOKEN"
    );
    expect(searchParams.get("correlationId")).toBe("a b&c");
  });

  it("Omits empty values and never duplicates the outcome", () => {
    redirectWithOutcome(OUTCOME_ROUTE.GENERIC_ERROR, undefined, {
      reason: "SDK_BUILD_ERROR",
      correlationId: "",
      rptId: undefined
    });
    const { searchParams } = new URL(global.location.href);
    expect(global.location.href).toBe(
      `${outcomesUrl}?outcome=1&reason=SDK_BUILD_ERROR`
    );
    expect(searchParams.getAll("outcome")).toEqual(["1"]);
  });

  it("Adds nothing, not even a trailing '&', when every detail is empty", () => {
    redirectWithOutcome(OUTCOME_ROUTE.GENERIC_ERROR, undefined, {
      reason: ""
    });
    expect(global.location.href).toBe(`${outcomesUrl}?outcome=1`);
    redirectForPaymentWithContextualOnboarding(
      "walletId",
      OUTCOME_ROUTE.GENERIC_ERROR,
      "transactionId",
      { reason: "" }
    );
    expect(global.location.href).toBe(
      `${contextualUrl}?outcome=1&walletId=walletId&transactionId=transactionId`
    );
  });

  it("Keeps the details out of the fragment", () => {
    redirectWithOutcome(OUTCOME_ROUTE.GENERIC_ERROR, undefined, {
      reason: "SDK_BUILD_ERROR"
    });
    expect(new URL(global.location.href).hash).toBe("");
  });
});
