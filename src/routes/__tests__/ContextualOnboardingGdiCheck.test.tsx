/* eslint-disable 
    @typescript-eslint/no-var-requires
*/
/* eslint-disable functional/immutable-data */
import React from "react";
import { render, act } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k })
}));
const walletContextualOnboardingEcommerceFeUrl = "https://ecommerce-fe/esito";
jest.mock("../../config", () => ({
  getConfigOrThrow: () => ({
    WALLET_GDI_CHECK_TIMEOUT: 100,
    WALLET_CONTEXTUAL_ONBOARDING_ECOMMERCE_FE_OUTCOME_URL:
      walletContextualOnboardingEcommerceFeUrl
  })
}));

const mockGetFragments = jest.fn().mockReturnValue({
  sessionToken: "tok123",
  clientId: "IO",
  transactionId: "tx123",
  gdiIframeUrl: "http://localhost"
});
const mockGetBase64Fragment = jest.fn().mockReturnValue("https://iframe.url");
const mockRedirectWithOutcome = jest.fn();
jest.mock("../../utils/urlUtilities", () => ({
  getFragments: mockGetFragments,
  getBase64Fragment: mockGetBase64Fragment,
  redirectToClient: jest.fn(),
  redirectWithOutcome: mockRedirectWithOutcome
}));

const mockSetSessionItem = jest.fn();
jest.mock("../../utils/storage", () => ({
  SessionItems: { sessionToken: "sessionToken" },
  setSessionItem: mockSetSessionItem
}));

const buildSdk = jest.fn();
jest.mock("../../hooks/useNpgSdk", () => ({
  useNpgSdk: () => ({
    buildSdk,
    sdkReady: false
  })
}));

const originalLocation = window.location;
beforeAll(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...originalLocation, replace: jest.fn() }
  });
});

afterAll(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: originalLocation
  });
});

import ContextualOnboardingGdiCheckPage from "../ContextualOnboardingGdiCheck";
import { OUTCOME_ROUTE, ROUTE_FRAGMENT } from "../../routes/models/routeModel";
import { ErrorReason } from "../../utils/errors/errorReason";
import { SdkBuild } from "../../hooks/useNpgSdk";

describe("ContextualOnboardingGdiCheckPage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("navigates to the correct route after the configured timeout", () => {
    jest.useFakeTimers();
    jest
      .spyOn(require("../../hooks/useNpgSdk"), "useNpgSdk")
      .mockReturnValue({ buildSdk, sdkReady: true });

    render(<ContextualOnboardingGdiCheckPage />);

    act(() => {
      jest.advanceTimersByTime(100);
    });

    const expectedPath = `${walletContextualOnboardingEcommerceFeUrl}#${ROUTE_FRAGMENT.CLIENT_ID}=IO&${ROUTE_FRAGMENT.TRANSACTION_ID}=tx123&${ROUTE_FRAGMENT.SESSION_TOKEN}=tok123`;
    expect(window.location.replace).toHaveBeenCalledWith(expectedPath);

    jest.useRealTimers();
  });

  it.each([
    ErrorReason.SDK_LOAD_ERROR,
    ErrorReason.SDK_BUILD_ERROR,
    ErrorReason.SDK_CONFIRM_ERROR,
    ErrorReason.SDK_UNEXPECTED_FLOW_STATE
  ])("onBuildError => redirectWithOutcome GENERIC_ERROR with %s", (reason) => {
    // eslint-disable-next-line functional/no-let
    let sdkCallbacks: SdkBuild | undefined;
    jest
      .spyOn(require("../../hooks/useNpgSdk"), "useNpgSdk")
      .mockImplementation((callbacks) => {
        sdkCallbacks = callbacks as SdkBuild;
        return { buildSdk, sdkReady: false };
      });

    render(<ContextualOnboardingGdiCheckPage />);
    act(() => {
      sdkCallbacks?.onBuildError(reason);
    });

    expect(mockRedirectWithOutcome).toHaveBeenCalledWith(
      OUTCOME_ROUTE.GENERIC_ERROR,
      undefined,
      { reason, transactionId: "tx123" }
    );
  });
});
