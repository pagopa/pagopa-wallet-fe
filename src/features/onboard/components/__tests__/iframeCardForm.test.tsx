/* eslint-disable @typescript-eslint/ban-ts-comment */
/* eslint-disable functional/immutable-data */
import React from "react";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor
} from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";

// eslint-disable-next-line functional/no-let
let buildCfg: any;

/** Must match WALLET_NPG_SDK_URL in jest.setup.js. */
const SDK_URL = "http://localhost/sdk";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k })
}));

jest.mock("@mui/material", () => ({
  Box: ({ children, ...props }: any) => (
    <div data-testid="mui-box" {...props}>
      {children}
    </div>
  ),
  FormControlLabel: ({ control, label, ...rest }: any) => (
    <label data-testid="mui-fcl" {...rest}>
      {label}
      {control}
    </label>
  )
}));

jest.mock("../../../../components/commons/ErrorModal", () => ({
  __esModule: true,
  default: ({ open }: any) =>
    open ? <div data-testid="error-modal">ERR</div> : null
}));

jest.mock("../../../../components/FormButtons/FormButtons", () => ({
  FormButtons: ({ handleSubmit, disabledSubmit, loadingSubmit }: any) => (
    <button
      data-testid="submit-button"
      onClick={handleSubmit}
      disabled={disabledSubmit}
      data-loading={String(loadingSubmit)}
    >
      Submit
    </button>
  )
}));

jest.mock("../IframeCardField", () => ({
  IframeCardField: ({ id, loaded }: any) => (
    <div data-testid={`iframe-field-${id}`} data-loaded={String(loaded)}>
      {id}
    </div>
  )
}));

jest.mock("../CustomSwitch", () => (props: any) => (
  <input
    type="checkbox"
    data-testid="custom-switch"
    defaultChecked={props.defaultChecked}
    disabled={props.disabled}
    onChange={(e) => props.onChange(e, (e.target as HTMLInputElement).checked)}
  />
));

jest.mock("../../../../routes/models/routeModel", () => ({
  OUTCOME_ROUTE: {
    GENERIC_ERROR: "GENERIC_ERROR",
    AUTH_ERROR: "AUTH_ERROR",
    SUCCESS: "SUCCESS"
  },
  ROUTE_FRAGMENT: {
    SESSION_TOKEN: "sessionToken",
    WALLET_ID: "walletId"
  },
  WalletRoutes: {
    GDI_CHECK: "GDI_CHECK",
    ESITO: "ESITO",
    ERRORE: "ERRORE"
  }
}));

const clearNavigationEvents = jest.fn();
jest.mock("../../../../utils/eventListener", () => ({
  clearNavigationEvents: jest.fn(() => clearNavigationEvents())
}));

const buildConfigMock = jest.fn((cfg: any) => cfg);
jest.mock("../../../../utils/buildConfig", () => ({
  __esModule: true,
  default: (cfg: any) => buildConfigMock(cfg)
}));

const cardDecode = jest.fn();
const apmDecode = jest.fn();
const ctxDecode = jest.fn();

jest.mock(
  "../../../../../generated/definitions/webview-payment-wallet/WalletVerifyRequestCardDetails",
  () => ({
    WalletVerifyRequestCardDetails: {
      decode: (...args: Array<any>) => cardDecode(...args)
    }
  })
);

jest.mock(
  "../../../../../generated/definitions/webview-payment-wallet/WalletVerifyRequestAPMDetails",
  () => ({
    WalletVerifyRequestAPMDetails: {
      decode: (...args: Array<any>) => apmDecode(...args)
    }
  })
);

jest.mock(
  "../../../../../generated/definitions/webview-payment-wallet/WalletVerifyRequestContextualCardDetails",
  () => ({
    WalletVerifyRequestContextualCardDetails: {
      decode: (...args: Array<any>) => ctxDecode(...args)
    }
  })
);

const setSessionItemMock = jest.fn() as jest.Mock;
const removeSessionItemMock = jest.fn() as jest.Mock;
const getFragmentsMock = jest.fn().mockReturnValue({
  sessionToken: "mockSessionToken",
  walletId: "mockWalletId",
  transactionId: "mockTransactionId"
}) as unknown as jest.Mock;

const redirectForPaymentWithContextualOnboardingMock = jest.fn() as jest.Mock;
const redirectToIoAppForPaymentMock = jest.fn() as jest.Mock;
const redirectWithOutcomeMock = jest.fn() as jest.Mock;

const apiCreateSessionWalletMock = jest.fn() as jest.Mock;
const apiValidationsMock = jest.fn() as jest.Mock;

jest.mock("../../../../utils", () => ({
  __esModule: true,
  default: {
    url: {
      getFragments: getFragmentsMock,
      redirectForPaymentWithContextualOnboarding:
        redirectForPaymentWithContextualOnboardingMock,
      redirectToIoAppForPayment: redirectToIoAppForPaymentMock,
      redirectWithOutcome: redirectWithOutcomeMock
    },
    storage: {
      setSessionItem: setSessionItemMock,
      removeSessionItem: removeSessionItemMock,
      SessionItems: {
        sessionToken: "sessionToken",
        walletId: "walletId",
        orderId: "orderId"
      }
    },
    api: {
      npg: {
        createSessionWallet: apiCreateSessionWalletMock,
        validations: apiValidationsMock
      }
    }
  }
}));

const navigate = jest.fn();
jest.mock("react-router-dom", () => {
  const actual = jest.requireActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => navigate
  };
});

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

const Right = (right: any) => ({ _tag: "Right", right });
const Left = (left: any) => ({ _tag: "Left", left });

const confirmDataMock = jest.fn((cb?: () => void) => cb && cb());
beforeEach(() => {
  jest.clearAllMocks();
  // @ts-ignore
  global.Build = jest.fn().mockImplementation((cfg: any) => {
    buildCfg = cfg;
    return { confirmData: confirmDataMock };
  });
  // The NPG SDK is now loaded by useNpgSdk, which first fetches the published
  // integrity hash: without this the SDK never loads and no Build is created.
  (global as any).fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ integrityHash: "sha384-test" })
  });
});

afterEach(() => {
  document.head.querySelectorAll("script").forEach((s) => s.remove());
  delete (global as any).fetch;
});

/**
 * The Build instance is created only once the NPG SDK script has loaded and
 * passed its SRI check. jsdom does not actually load external scripts, so the
 * `load` event has to be dispatched by hand to move the hook to sdkReady
 * (`error` simulates a failed load or SRI check).
 */
const flushNpgSdkLoad = async (event: "load" | "error" = "load") => {
  const script = await waitFor(() => {
    const el = Array.from(document.head.querySelectorAll("script")).find(
      (s) => s.getAttribute("src") === SDK_URL
    );
    if (!el) {
      throw new Error("NPG SDK script has not been appended yet");
    }
    return el;
  });
  await act(async () => {
    script.dispatchEvent(new Event(event));
  });
};

/** KO back to IO on the contextual payment url, with the details when given */
const expectGenericErrorRedirect = (details?: { reason: string }) =>
  waitFor(() => {
    expect(redirectForPaymentWithContextualOnboardingMock).toHaveBeenCalledWith(
      "mockWalletId",
      "GENERIC_ERROR",
      "mockTransactionId",
      ...(details ? [details] : [])
    );
  });

import IframeCardForm from "../IframeCardForm";
import { ErrorReason } from "../../../../utils/errors/errorReason";

const sessionResponse = {
  orderId: "order-123",
  sessionData: {
    cardFormFields: [
      { id: "CARD_NUMBER" },
      { id: "EXPIRATION_DATE" },
      { id: "SECURITY_CODE" },
      { id: "CARDHOLDER_NAME" }
    ]
  }
};

const renderForm = async (
  props: Partial<React.ComponentProps<typeof IframeCardForm>> = {}
) => {
  const result = render(
    <MemoryRouter>
      <IframeCardForm isPayment {...props} />
    </MemoryRouter>
  );
  await flushNpgSdkLoad();
  return result;
};

describe("IframeCardForm", () => {
  beforeEach(() => {
    buildCfg = undefined;
  });

  it("base render + onAllFieldsLoaded passes loaded=true to the fields", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));
    apiValidationsMock.mockResolvedValue(Right({ details: {} }));
    cardDecode.mockReturnValue({ _tag: "Left", left: {} });
    apmDecode.mockReturnValue({ _tag: "Left", left: {} });
    ctxDecode.mockReturnValue({ _tag: "Left", left: {} });

    await renderForm();

    await screen.findByTestId("iframe-field-CARD_NUMBER");

    act(() => {
      buildCfg.onAllFieldsLoaded();
    });
    await waitFor(() => {
      expect(screen.getByTestId("iframe-field-CARD_NUMBER")).toHaveAttribute(
        "data-loaded",
        "true"
      );
    });
  });

  it("submit => confirm => onReadyForPayment => branch CARD details => navigate to GDI_CHECK with state", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));
    apiValidationsMock.mockResolvedValue(
      Right({ details: { some: "payload" } })
    );
    cardDecode.mockReturnValue({
      _tag: "Right",
      right: { iframeUrl: "https://example.test/iframe" }
    });

    await renderForm();

    await screen.findByTestId("iframe-field-CARD_NUMBER");
    buildCfg.onReadyForPayment();

    const submit = screen.getByTestId("submit-button");
    submit.removeAttribute("disabled");
    fireEvent.click(submit);

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith("/GDI_CHECK", {
        state: { gdiIframeUrl: "https://example.test/iframe" }
      });
    });
  });

  it("APM details => external redirect via window.location.replace", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));
    apiValidationsMock.mockResolvedValue(
      Right({ details: { some: "payload" } })
    );
    cardDecode.mockReturnValue({ _tag: "Left", left: {} });
    apmDecode.mockReturnValue({
      _tag: "Right",
      right: { redirectUrl: "https://pay.example/redirect" }
    });

    await renderForm();

    await screen.findByTestId("iframe-field-CARD_NUMBER");
    // @ts-ignore
    buildCfg.onReadyForPayment();

    await waitFor(() => {
      expect(window.location.replace).toHaveBeenCalledWith(
        "https://pay.example/redirect"
      );
    });
  });

  it("Contextual details => redirectForPaymentWithContextualOnboarding SUCCESS", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));
    apiValidationsMock.mockResolvedValue(
      Right({ details: { some: "payload" } })
    );
    cardDecode.mockReturnValue({ _tag: "Left", left: {} });
    apmDecode.mockReturnValue({ _tag: "Left", left: {} });
    ctxDecode.mockReturnValue({ _tag: "Right", right: { ok: true } });

    await renderForm();

    await screen.findByTestId("iframe-field-CARD_NUMBER");
    // @ts-ignore
    buildCfg.onReadyForPayment();

    await waitFor(() => {
      expect(
        redirectForPaymentWithContextualOnboardingMock
      ).toHaveBeenCalledWith("mockWalletId", "SUCCESS", "mockTransactionId");
    });
  });

  it("all decode Left => redirectForPaymentWithContextualOnboarding GENERIC_ERROR", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));
    apiValidationsMock.mockResolvedValue(Right({ details: {} }));
    cardDecode.mockReturnValue({ _tag: "Left", left: {} });
    apmDecode.mockReturnValue({ _tag: "Left", left: {} });
    ctxDecode.mockReturnValue({ _tag: "Left", left: {} });

    await renderForm();

    await screen.findByTestId("iframe-field-CARD_NUMBER");
    // @ts-ignore
    buildCfg.onReadyForPayment();

    await expectGenericErrorRedirect();
  });

  it("onPaymentComplete => navigate a /ESITO and clearNavigationEvents", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));
    apiValidationsMock.mockResolvedValue(Right({ details: {} }));
    cardDecode.mockReturnValue({ _tag: "Left", left: {} });
    apmDecode.mockReturnValue({ _tag: "Left", left: {} });
    ctxDecode.mockReturnValue({ _tag: "Left", left: {} });

    await renderForm();
    await screen.findByTestId("iframe-field-CARD_NUMBER");
    buildCfg.onPaymentComplete();

    expect(clearNavigationEvents).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/ESITO");
  });

  it("onPaymentRedirect => clearNavigationEvents + window.location.replace", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));

    await renderForm();
    await screen.findByTestId("iframe-field-CARD_NUMBER");

    buildCfg.onPaymentRedirect("https://acs.example/challenge");

    expect(clearNavigationEvents).toHaveBeenCalled();
    expect(window.location.replace).toHaveBeenCalledWith(
      "https://acs.example/challenge"
    );
  });

  it("removes the stale orderId before creating the session", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(
      Left({
        reason: ErrorReason.SESSION_HTTP_ERROR,
        outcome: "GENERIC_ERROR"
      })
    );

    await renderForm();

    await waitFor(() => expect(apiCreateSessionWalletMock).toHaveBeenCalled());
    expect(removeSessionItemMock).toHaveBeenCalledWith("orderId");
    expect(removeSessionItemMock.mock.invocationCallOrder[0]).toBeLessThan(
      apiCreateSessionWalletMock.mock.invocationCallOrder[0]
    );
    // a failed session does not store a new orderId either
    expect(setSessionItemMock).not.toHaveBeenCalledWith(
      "orderId",
      expect.anything()
    );
  });

  it("createSessionWallet Left in payment => contextual KO with the reason, outcome always GENERIC_ERROR", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(
      Left({ reason: ErrorReason.SESSION_HTTP_ERROR, outcome: "AUTH_ERROR" })
    );

    await renderForm();

    await expectGenericErrorRedirect({
      reason: ErrorReason.SESSION_HTTP_ERROR
    });
    expect(redirectWithOutcomeMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId("error-modal")).not.toBeInTheDocument();
  });

  it.each([
    [ErrorReason.SESSION_HTTP_ERROR, "AUTH_ERROR"],
    [ErrorReason.SESSION_TIMEOUT_OR_NETWORK, "GENERIC_ERROR"],
    [ErrorReason.SESSION_DECODE_ERROR, "GENERIC_ERROR"]
  ])(
    "createSessionWallet Left in onboarding => redirectWithOutcome with %s and outcome %s",
    async (reason, outcome) => {
      apiCreateSessionWalletMock.mockResolvedValue(Left({ reason, outcome }));

      await renderForm({ isPayment: false });

      await waitFor(() => {
        expect(redirectWithOutcomeMock).toHaveBeenCalledWith(
          outcome,
          undefined,
          { reason, walletId: "mockWalletId" }
        );
      });
      expect(
        redirectForPaymentWithContextualOnboardingMock
      ).not.toHaveBeenCalled();
      expect(screen.queryByTestId("error-modal")).not.toBeInTheDocument();
    }
  );

  it("validations Left during onReadyForPayment => onError => show ErrorModal", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));
    apiValidationsMock.mockResolvedValue(Left(new Error("val KO")));

    await renderForm();
    await screen.findByTestId("iframe-field-CARD_NUMBER");

    buildCfg.onReadyForPayment();

    await waitFor(() => {
      expect(screen.getByTestId("error-modal")).toBeInTheDocument();
    });
  });

  it("isPayment=false => onBuildError => redirectWithOutcome GENERIC_ERROR with the reason", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));

    await renderForm({ isPayment: false });

    await screen.findByTestId("iframe-field-CARD_NUMBER");
    act(() => {
      buildCfg.onBuildError(ErrorReason.SDK_CONFIRM_ERROR);
    });

    expect(redirectWithOutcomeMock).toHaveBeenCalledWith(
      "GENERIC_ERROR",
      undefined,
      {
        reason: ErrorReason.SDK_CONFIRM_ERROR,
        walletId: "mockWalletId"
      }
    );
    expect(window.location.replace).not.toHaveBeenCalledWith("/ERRORE");
  });

  it("isPayment=true => onBuildError => contextual KO with the reason", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));

    await renderForm();

    await screen.findByTestId("iframe-field-CARD_NUMBER");
    act(() => {
      buildCfg.onBuildError(ErrorReason.SDK_UNEXPECTED_FLOW_STATE);
    });

    await expectGenericErrorRedirect({
      reason: ErrorReason.SDK_UNEXPECTED_FLOW_STATE
    });
  });

  it("Build throws => onBuildError => KO with SDK_BUILD_ERROR", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));
    // @ts-ignore
    global.Build = jest.fn().mockImplementation(() => {
      throw new Error("build KO");
    });

    await renderForm();

    await expectGenericErrorRedirect({ reason: ErrorReason.SDK_BUILD_ERROR });
    expect(
      redirectForPaymentWithContextualOnboardingMock
    ).toHaveBeenCalledTimes(1);
  });

  it("integrity hash not fetched => onBuildError => contextual KO with SDK_LOAD_ERROR", async () => {
    const errorSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    (global as any).fetch = jest.fn().mockRejectedValue(new Error("network"));
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));

    render(
      <MemoryRouter>
        <IframeCardForm isPayment />
      </MemoryRouter>
    );

    await expectGenericErrorRedirect({ reason: ErrorReason.SDK_LOAD_ERROR });
    expect(
      redirectForPaymentWithContextualOnboardingMock
    ).toHaveBeenCalledTimes(1);
    expect((global as any).Build).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("SDK script error (load or SRI) in onboarding => redirectWithOutcome with SDK_LOAD_ERROR", async () => {
    const errorSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));

    render(
      <MemoryRouter>
        <IframeCardForm isPayment={false} />
      </MemoryRouter>
    );

    await flushNpgSdkLoad("error");

    expect(redirectWithOutcomeMock).toHaveBeenCalledTimes(1);
    expect(redirectWithOutcomeMock).toHaveBeenCalledWith(
      "GENERIC_ERROR",
      undefined,
      {
        reason: ErrorReason.SDK_LOAD_ERROR,
        walletId: "mockWalletId"
      }
    );
    expect((global as any).Build).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("confirmData triggers => onError => ErrorModal", async () => {
    apiCreateSessionWalletMock.mockResolvedValue(Right(sessionResponse));

    // @ts-ignore
    global.Build = jest.fn().mockImplementation((_cfg: any) => ({
      confirmData: () => {
        throw new Error("confirm KO");
      }
    }));

    await renderForm();
    await screen.findByTestId("iframe-field-CARD_NUMBER");

    const submit = screen.getByTestId("submit-button");
    submit.removeAttribute("disabled");
    fireEvent.click(submit);

    await waitFor(() => {
      expect(screen.getByTestId("error-modal")).toBeInTheDocument();
    });
  });
});
