import * as O from "fp-ts/Option";
import { OrderId } from "../../../generated/definitions/webview-payment-wallet/OrderId";
import { WalletId } from "../../../generated/definitions/webview-payment-wallet/WalletId";

enum SessionItems {
  walletId = "walletId",
  sessionToken = "sessionToken",
  orderId = "orderId"
}

/**
 * Returns the current value associated with the given key, or none when the
 * key does not exist or the storage is unavailable
 */
const getSessionItem = (item: SessionItems) => {
  try {
    const sessionItem = sessionStorage.getItem(item as string);
    return sessionItem ? O.some({ key: item, value: sessionItem }) : O.none;
  } catch {
    return O.none;
  }
};

/**
 * Sets the value of the pair identified by key to value, creating a new key/value pair if none existed for key previously.
 * Throws a "QuotaExceededError" DOMException exception if the new value couldn't be set.
 * (Setting could fail if, e.g., the user has disabled storage for the site, or if the quota has been exceeded.)
 */
function setSessionItem(key: SessionItems, value: string | OrderId | WalletId) {
  try {
    sessionStorage.setItem(key as string, value);
    return O.some({ key, value });
  } catch {
    return O.none;
  }
}

/**
 * Removes the item, e.g. to drop data left by a previous attempt.
 * Like setSessionItem it never throws: the storage can be unavailable
 * (e.g. SecurityError when the browser blocks it).
 */
const removeSessionItem = (item: SessionItems) => {
  try {
    sessionStorage.removeItem(item as string);
    return O.some(item);
  } catch {
    return O.none;
  }
};

const isStateEmpty = (item: SessionItems) => O.isNone(getSessionItem(item));

const clearStorage = () => {
  try {
    sessionStorage.clear();
  } catch {
    // storage unavailable
  }
};

export default {
  isStateEmpty,
  clearStorage,
  getSessionItem,
  setSessionItem,
  removeSessionItem,
  SessionItems
};
