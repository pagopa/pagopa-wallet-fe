import { ErrorReason, getMissingParamsReason } from "../../errors/errorReason";

describe("getMissingParamsReason", () => {
  it("Returns an empty string when no value is missing", () => {
    expect(
      getMissingParamsReason([
        ["orderId", ErrorReason.MISSING_ORDER_ID],
        ["token", ErrorReason.MISSING_SESSION_TOKEN]
      ])
    ).toBe("");
  });

  it("Returns the reason of the only missing value", () => {
    expect(
      getMissingParamsReason([
        ["orderId", ErrorReason.MISSING_ORDER_ID],
        [undefined, ErrorReason.MISSING_SESSION_TOKEN]
      ])
    ).toBe(ErrorReason.MISSING_SESSION_TOKEN);
  });

  it("Joins the reasons of all the missing values with a comma, in order", () => {
    expect(
      getMissingParamsReason([
        [undefined, ErrorReason.MISSING_WALLET_ID],
        ["orderId", ErrorReason.MISSING_ORDER_ID],
        [undefined, ErrorReason.MISSING_SESSION_TOKEN]
      ])
    ).toBe("MISSING_WALLET_ID,MISSING_SESSION_TOKEN");
  });

  it("Treats null and empty string as missing", () => {
    expect(
      getMissingParamsReason([
        [null, ErrorReason.MISSING_ORDER_ID],
        ["", ErrorReason.MISSING_SESSION_TOKEN]
      ])
    ).toBe("MISSING_ORDER_ID,MISSING_SESSION_TOKEN");
  });

  it("Returns an empty string when there is nothing to check", () => {
    expect(getMissingParamsReason([])).toBe("");
  });
});
