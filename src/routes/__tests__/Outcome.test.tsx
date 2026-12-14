import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import * as O from "fp-ts/Option";
import Outcome from "../Outcome";
import * as utils from "../../utils";
import * as configModule from "../../config";
import { OUTCOME_ROUTE } from "../models/routeModel";
import { ErrorReason } from "../../utils/errors/errorReason";

// Mock i18n
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key
  })
}));

// Mock PageContainer
jest.mock("../../components/commons/PageContainer", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  )
}));

// Mock config
jest.mock("../../config", () => ({
  getConfigOrThrow: jest.fn()
}));

// Mock utils
jest.mock("../../utils", () => ({
  storage: {
    getSessionItem: jest.fn(),
    SessionItems: {
      walletId: "walletId",
      orderId: "orderId",
      sessionToken: "sessionToken"
    }
  },
  url: {
    redirectWithOutcome: jest.fn()
  },
  api: {
    npg: {
      getSessionWallet: jest.fn()
    }
  }
}));

describe("Outcome page", () => {
  const mockedGetSessionItem = utils.default.storage
    .getSessionItem as jest.Mock;
  const mockedRedirect = utils.default.url.redirectWithOutcome as jest.Mock;
  const mockedGetSessionWallet = utils.default.api.npg
    .getSessionWallet as jest.Mock;
  const mockedGetConfig = configModule.getConfigOrThrow as jest.Mock;

  /** Session storage with the given items only */
  const mockSessionItems = (items: Record<string, string>) =>
    mockedGetSessionItem.mockImplementation((key: string) =>
      key in items ? O.some({ value: items[key] }) : O.none
    );

  const allSessionItems = {
    walletId: "my-wallet-id",
    orderId: "my-order-id",
    sessionToken: "my-token"
  };

  const expectRedirect = (...args: Array<unknown>) =>
    waitFor(() => expect(mockedRedirect).toHaveBeenCalledWith(...args));

  const expectGenericErrorRedirect = (reason: string, walletId?: string) =>
    expectRedirect(OUTCOME_ROUTE.GENERIC_ERROR, undefined, {
      reason,
      walletId
    });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetAllMocks();
    mockedGetConfig.mockReturnValue({
      WALLET_SHOW_CONTINUE_IO_BTN_DELAY_MILLIS: 500
    });
  });

  it("shows loading and then outcome content on successful API response", async () => {
    mockSessionItems(allSessionItems);
    mockedGetSessionWallet.mockResolvedValue({
      _tag: "Right",
      right: {
        outcome: 0
      }
    });

    render(<Outcome />);

    // Circular progress should be visible
    expect(screen.getByRole("progressbar")).toBeInTheDocument();

    // Wait for content to appear
    await waitFor(() =>
      expect(screen.getByText("resultPage.justFewMoments")).toBeInTheDocument()
    );

    expect(
      screen.getByText("resultPage.completeOperationMsg")
    ).toBeInTheDocument();
    expect(screen.getByText("resultPage.continueToIO")).toBeInTheDocument();
  });

  it("redirects with all the MISSING_* reasons when no session data is stored", async () => {
    mockSessionItems({});

    render(<Outcome />);

    await expectGenericErrorRedirect(
      "MISSING_WALLET_ID,MISSING_ORDER_ID,MISSING_SESSION_TOKEN"
    );
    expect(mockedGetSessionWallet).not.toHaveBeenCalled();
  });

  it.each([
    ["walletId", ErrorReason.MISSING_WALLET_ID],
    ["orderId", ErrorReason.MISSING_ORDER_ID],
    ["sessionToken", ErrorReason.MISSING_SESSION_TOKEN]
  ])(
    "redirects with the specific reason when only %s is missing",
    async (missing, reason) => {
      const { [missing]: _removed, ...items } = allSessionItems as Record<
        string,
        string
      >;
      mockSessionItems(items);

      render(<Outcome />);

      // the walletId, when stored, is sent along to trace the attempt
      await expectGenericErrorRedirect(reason, items.walletId);
      expect(mockedGetSessionWallet).not.toHaveBeenCalled();
    }
  );

  it("redirects with only the missing reasons when some data is missing", async () => {
    mockSessionItems({ walletId: "my-wallet-id" });

    render(<Outcome />);

    await expectGenericErrorRedirect(
      "MISSING_ORDER_ID,MISSING_SESSION_TOKEN",
      "my-wallet-id"
    );
  });

  it.each([
    ErrorReason.MAX_RETRIES_REACHED,
    ErrorReason.OUTCOME_TIMEOUT_OR_NETWORK,
    ErrorReason.OUTCOME_DECODE_ERROR,
    ErrorReason.OUTCOME_HTTP_ERROR
  ])(
    "redirects with GENERIC_ERROR and %s on failed API response",
    async (reason) => {
      mockSessionItems(allSessionItems);
      mockedGetSessionWallet.mockResolvedValue({
        _tag: "Left",
        left: reason
      });

      render(<Outcome />);

      await expectGenericErrorRedirect(reason, "my-wallet-id");
      expect(mockedGetSessionWallet).toHaveBeenCalledWith(
        "my-wallet-id",
        "my-order-id",
        "my-token"
      );
    }
  );

  it("redirects with MISSING_OUTCOME when outcome is undefined", async () => {
    mockSessionItems(allSessionItems);
    mockedGetSessionWallet.mockResolvedValue({
      _tag: "Right",
      right: {
        outcome: undefined
      }
    });

    render(<Outcome />);

    await expectGenericErrorRedirect(
      ErrorReason.MISSING_OUTCOME,
      "my-wallet-id"
    );
  });

  it("falls back to GENERIC_ERROR when outcome is null", async () => {
    mockSessionItems(allSessionItems);
    mockedGetSessionWallet.mockResolvedValue({
      _tag: "Right",
      right: {
        outcome: null
      }
    });

    render(<Outcome />);

    await expectRedirect(OUTCOME_ROUTE.GENERIC_ERROR, undefined, undefined);
  });

  it("redirects with outcome 0 and passes walletId, without error details", async () => {
    mockSessionItems(allSessionItems);
    mockedGetSessionWallet.mockResolvedValue({
      _tag: "Right",
      right: {
        outcome: 0
      }
    });

    render(<Outcome />);

    await expectRedirect(0, "my-wallet-id", undefined);
  });

  it("redirects with the KO outcome from the backend, without error details", async () => {
    mockSessionItems(allSessionItems);
    mockedGetSessionWallet.mockResolvedValue({
      _tag: "Right",
      right: {
        outcome: 8
      }
    });

    render(<Outcome />);

    await expectRedirect(8, undefined, undefined);
  });

  it("calls redirect on button click", async () => {
    mockSessionItems(allSessionItems);
    mockedGetSessionWallet.mockResolvedValue({
      _tag: "Right",
      right: {
        outcome: 1
      }
    });

    render(<Outcome />);

    await waitFor(() =>
      expect(screen.getByText("resultPage.continueToIO")).toBeInTheDocument()
    );

    await userEvent.click(screen.getByText("resultPage.continueToIO"));

    expect(mockedRedirect).toHaveBeenCalledTimes(2);
    expect(mockedRedirect).toHaveBeenLastCalledWith(1, undefined, undefined);
  });

  it("resends the same error details on button click", async () => {
    mockSessionItems(allSessionItems);
    mockedGetSessionWallet.mockResolvedValue({
      _tag: "Left",
      left: ErrorReason.MAX_RETRIES_REACHED
    });

    render(<Outcome />);

    await waitFor(() =>
      expect(screen.getByText("resultPage.continueToIO")).toBeInTheDocument()
    );

    await userEvent.click(screen.getByText("resultPage.continueToIO"));

    expect(mockedRedirect).toHaveBeenCalledTimes(2);
    expect(mockedRedirect).toHaveBeenLastCalledWith(
      OUTCOME_ROUTE.GENERIC_ERROR,
      undefined,
      { reason: ErrorReason.MAX_RETRIES_REACHED, walletId: "my-wallet-id" }
    );
  });
});
