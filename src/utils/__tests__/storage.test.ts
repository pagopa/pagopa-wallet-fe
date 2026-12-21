import * as O from "fp-ts/Option";
import storage from "../storage";
const {
  setSessionItem,
  getSessionItem,
  removeSessionItem,
  clearStorage,
  isStateEmpty,
  SessionItems
} = storage;

beforeEach(() => clearStorage());

describe("Storage utilties:", () => {
  it("setSessionItem works correctly", () => {
    expect(isStateEmpty(SessionItems.orderId)).toBeTruthy();
    const result = setSessionItem(SessionItems.orderId, "1234");
    expect(result).toEqual(
      O.some({ key: SessionItems.orderId, value: "1234" })
    );
    expect(sessionStorage.getItem(SessionItems.orderId)).toEqual("1234");
    expect(isStateEmpty(SessionItems.orderId)).toBeFalsy();
  });

  it("getSessionItem works correctly", () => {
    setSessionItem(SessionItems.orderId, "1234");
    const orderId = getSessionItem(SessionItems.orderId);
    expect(orderId).toEqual(
      O.some({ key: SessionItems.orderId, value: "1234" })
    );
    const wallet = getSessionItem(SessionItems.walletId);
    expect(wallet).toEqual(O.none);
  });

  it("clearStorage works correctly", () => {
    expect(isStateEmpty(SessionItems.orderId)).toBeTruthy();
  });
});

describe("Storage utilities with the storage blocked by the browser:", () => {
  const blocked = () => {
    throw new DOMException("The operation is insecure.", "SecurityError");
  };

  beforeEach(() => {
    (["getItem", "setItem", "removeItem", "clear"] as const).forEach((method) =>
      jest.spyOn(Storage.prototype, method).mockImplementation(blocked)
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it("getSessionItem returns none instead of throwing", () => {
    expect(getSessionItem(SessionItems.orderId)).toEqual(O.none);
    expect(isStateEmpty(SessionItems.orderId)).toBeTruthy();
  });

  it("setSessionItem returns none instead of throwing", () => {
    expect(setSessionItem(SessionItems.orderId, "1234")).toEqual(O.none);
  });

  it("removeSessionItem returns none instead of throwing", () => {
    expect(removeSessionItem(SessionItems.orderId)).toEqual(O.none);
  });

  it("clearStorage does not throw", () => {
    expect(() => clearStorage()).not.toThrow();
  });
});
