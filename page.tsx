"use client";
1
import { useSelector } from "react-redux";
import TradingViewChart from "../pool/TradingViewChart";
import { Button, SegmentedControl, Table } from "@mantine/core";
import { useState, useEffect } from "react";
import RightBarInput from "./rightBarInputs";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "../../../lib/axios";
import { useUser } from "../../../contexts/UserContext";
import useAuthGuard from "../../../hooks/useAuthGuard";
import { useI18n } from "@/contexts/I18nContext";

export interface Wallet {
  usdt: number;
  ethereum: number;
}

export interface Position {
  id: string;
  walletId: string;
  type: "BUY" | "SELL";
  mode: "LIMIT" | "MARKET";
  price: number;
  quantity: number;
  total: number;
  timestamp: Date;
  status?: "OPEN" | "CLOSED";
  stopSettings?: {
    id: string;
    stopLoss: number | null;
    takeProfit: number | null;
  } | null;
}

export interface LimitOrder {
  id: string;
  walletId: string;
  type: "BUY" | "SELL";
  targetPrice: number;
  quantity: number;
  total: number;
  timestamp: Date;
  createdAt: Date;
  status: "PENDING" | "EXECUTED" | "CANCELLED";
  stopSettings?: {
    id: string;
    stopLoss: number | null;
    takeProfit: number | null;
  } | null;
}

const spotPage = () => {
  const { Bitcoin, Ethereum, wsStatus } = useSelector(
    (state: any) => state.cryptoPrice
  );
  const { user } = useUser();
  const { t, locale } = useI18n();
  const localeCode =
    locale === "EN" ? "en-US" : locale === "RU" ? "ru-RU" : "uk-UA";
  useAuthGuard(); // Добавляем проверку аутентификации
  const [selectedBuy, setSelectedBuy] = useState<"BUY" | "SELL">("BUY");
  const [mode, setMode] = useState<"limit" | "market">("limit");
  const [mainTab, setMainTab] = useState<"trade" | "history">("trade");
  const queryClient = useQueryClient();

  useEffect(() => {
    if (user?.id) {
      api
        .get(`/trade/wallet`)
        .then((res) => {
          console.log("[SpotPage] Wallet checked/created:", res.data);
        })
        .catch((error) => {
          console.error("[SpotPage] Error checking/creating wallet:", error);
        });
    }
  }, [user?.id]);

  // Fetch wallet
  const {
    data: wallet,
    isLoading: walletLoading,
    error: walletError,
  } = useQuery({
    queryKey: ["wallet", user?.id],
    queryFn: () => api.get(`/trade/wallet`).then((res) => res.data as Wallet),
    enabled: !!user?.id,
  });

  // Fetch positions
  const {
    data: positions,
    isLoading: positionsLoading,
    error: positionsError,
  } = useQuery({
    queryKey: ["positions", user?.id],
    queryFn: () =>
      api.get(`/trade/positions`).then((res) => res.data as Position[]),
    enabled: !!user?.id,
  });

  // Fetch limit orders
  const {
    data: limitOrders,
    isLoading: limitOrdersLoading,
    error: limitOrdersError,
  } = useQuery({
    queryKey: ["limitOrders", user?.id],
    queryFn: () =>
      api.get(`/trade/limit-orders`).then((res) => res.data as LimitOrder[]),
    enabled: !!user?.id,
  });

  // Fetch spot trade history (BUY/SELL with PnL)
  const {
    data: spotHistory,
    isLoading: spotHistoryLoading,
    error: spotHistoryError,
  } = useQuery({
    queryKey: ["spotHistory", user?.id],
    queryFn: () =>
      api.get(`/trade/history`).then(
        (res) =>
          res.data as Array<{
            id: string;
            walletId: string;
            type: "BUY" | "SELL";
            price: number;
            quantity: number;
            total: number;
            pnl: number;
            createdAt: string;
          }>
      ),
    enabled: !!user?.id,
    staleTime: 5000,
  });

  // Mutation for canceling limit orders
  const cancelLimitOrderMutation = useMutation({
    mutationFn: (orderId: string) =>
      api
        .post("/trade/limit/cancel", { orderId })
        .then((res) => res.data as { wallet: Wallet }),
    onSuccess: (data) => {
      if (user?.id) {
        queryClient.setQueryData(["wallet", user.id], data.wallet);
        queryClient.invalidateQueries({ queryKey: ["limitOrders", user.id] });
        queryClient.invalidateQueries({ queryKey: ["positions", user.id] });
      }
    },
    onError: (error: any) => {
      const errorMessage =
        error.response?.data?.message ||
        error.message ||
        "Failed to cancel limit order";
      console.error("Failed to cancel limit order:", errorMessage);

      if (typeof window !== "undefined") {
        alert(`Ошибка отмены ордера: ${errorMessage}`);
      }
    },
  });

  const handleTrade = (
    newWallet: Wallet,
    position: Position | null,
    updatedPositions?: Position[]
  ) => {
    if (!user?.id) return;

    queryClient.setQueryData(["wallet", user.id], newWallet);

    if (updatedPositions) {
      queryClient.setQueryData(["positions", user.id], updatedPositions);
    } else if (position) {
      queryClient.setQueryData(
        ["positions", user.id],
        (old: Position[] | undefined) => [...(old || []), position]
      );
    }

    queryClient.invalidateQueries({ queryKey: ["wallet", user.id] });
    queryClient.invalidateQueries({ queryKey: ["positions", user.id] });
    queryClient.invalidateQueries({ queryKey: ["limitOrders", user.id] });
    queryClient.invalidateQueries({ queryKey: ["spotHistory", user.id] });
  };

  const handleLimitOrder = (order: LimitOrder) => {
    if (!user?.id) return;

    queryClient.setQueryData(
      ["limitOrders", user.id],
      (old: LimitOrder[] | undefined) => [...(old || []), order]
    );

    queryClient.invalidateQueries({ queryKey: ["wallet", user.id] });
    queryClient.invalidateQueries({ queryKey: ["limitOrders", user.id] });
  };

  const cancelLimitOrder = (orderId: string) => {
    cancelLimitOrderMutation.mutate(orderId);
  };

  useEffect(() => {
    if (!user?.id) return;

    const interval = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: ["wallet", user.id] });
      queryClient.invalidateQueries({ queryKey: ["positions", user.id] });
      queryClient.invalidateQueries({ queryKey: ["limitOrders", user.id] });
      queryClient.invalidateQueries({ queryKey: ["spotHistory", user.id] });
    }, 2000);

    return () => clearInterval(interval);
  }, [queryClient, user?.id]);

  if (
    walletLoading ||
    positionsLoading ||
    limitOrdersLoading ||
    spotHistoryLoading
  ) {
    return <div className="text-white">{t("spot.loading")}</div>;
  }

  if (walletError || positionsError || limitOrdersError || spotHistoryError) {
    return <div className="text-red-500">{t("spot.loadError")}</div>;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-purple-950 to-slate-950">
      {/* Floating Elements */}
      <div className="absolute top-20 left-10 w-20 h-20 bg-blue-500/20 rounded-full blur-xl animate-pulse"></div>
      <div className="absolute top-40 right-20 w-32 h-32 bg-purple-500/20 rounded-full blur-xl animate-pulse delay-1000"></div>
      <div className="absolute bottom-20 left-1/4 w-16 h-16 bg-pink-500/20 rounded-full blur-xl animate-pulse delay-500"></div>

      {/* Hero Section */}
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-blue-600/20 to-purple-600/20"></div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-8">
          <div className="text-center">
            <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold text-white mb-6">
              <span className="bg-gradient-to-r from-blue-400 to-purple-400 bg-clip-text text-transparent">
                {t("spot.title")}
              </span>
            </h1>
            <p className="text-base sm:text-lg lg:text-xl text-gray-300 mb-8 max-w-2xl mx-auto">
              {t("spot.subtitle")}
            </p>

            <div className="flex justify-center items-center">
              <SegmentedControl
                value={mainTab}
                onChange={(value) => setMainTab(value as "trade" | "history")}
                data={[
                  {
                    label: (
                      <span
                        style={{
                          color: mainTab === "trade" ? "#00ff88" : "#808080",
                        }}
                      >
                        {t("spot.trading")}
                      </span>
                    ),
                    value: "trade",
                  },
                  {
                    label: (
                      <span
                        style={{
                          color: mainTab === "history" ? "#00ff88" : "#808080",
                        }}
                      >
                        {t("spot.history")}
                      </span>
                    ),
                    value: "history",
                  },
                ]}
                radius="xl"
                fullWidth
                styles={{
                  root: {
                    "--sc-color": "#1F2937",
                    backgroundColor: "transparent",
                  },
                }}
              />
            </div>
          </div>
        </div>
      </div>
      <div className="relative max-w-10xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row items-start justify-between gap-6">
          {mainTab === "trade" ? (
            <>
              <div className="flex w-full lg:w-2/3 p-6 bg-gray-800/50 rounded-2xl backdrop-blur-sm border border-gray-700/50 hover:border-gray-600/50 transition-all duration-300">
                <TradingViewChart ticket="ETHUSDT" />
              </div>
              <div className="flex-1 flex-col w-full lg:w-auto">
                <div className="bg-gray-800/50 rounded-2xl backdrop-blur-sm border border-gray-700/50 hover:border-gray-600/50 transition-all duration-300 min-h-[664px]">
                  <div className="p-4 lg:p-8">
                    <div>
                      <SegmentedControl
                        value={selectedBuy}
                        onChange={(value) =>
                          setSelectedBuy(value as "BUY" | "SELL")
                        }
                        data={[
                          { label: t("common.buy"), value: "BUY" },
                          { label: t("common.sell"), value: "SELL" },
                        ]}
                        fullWidth
                        radius="xl"
                        size="md"
                        styles={{
                          root: {
                            backgroundColor: "#1a1a1a",
                            border: "none",
                          },
                          label: {
                            color: "white",
                            fontWeight: 600,
                          },
                          control: {
                            backgroundColor: "transparent",
                            border: "none",
                            "&[dataActive]": {
                              backgroundColor:
                                selectedBuy === "BUY" ? "#16a34a" : "#dc2626",
                              color: "white",
                            },
                          },
                          indicator: {
                            backgroundColor:
                              selectedBuy === "BUY" ? "#16a34a" : "#dc2626",
                          },
                        }}
                      />
                    </div>
                    <div className="flex justify-center items-center mt-4">
                      <SegmentedControl
                        value={mode}
                        onChange={(value) =>
                          setMode(value as "limit" | "market")
                        }
                        data={[
                          {
                            label: (
                              <span
                                style={{
                                  color:
                                    mode === "limit" ? "#00ff88" : "#808080",
                                }}
                              >
                                {t("futures.limit")}
                              </span>
                            ),
                            value: "limit",
                          },
                          {
                            label: (
                              <span
                                style={{
                                  color:
                                    mode === "market" ? "#00ff88" : "#808080",
                                }}
                              >
                                {t("futures.market")}
                              </span>
                            ),
                            value: "market",
                          },
                        ]}
                        radius="xl"
                        fullWidth
                        styles={{
                          root: {
                            backgroundColor: "transparent",
                            border: "none",
                          },
                          control: {
                            backgroundColor: "transparent",
                            border: "none",
                          },
                          label: {
                            fontWeight: 500,
                            transition: "color 150ms ease",
                          },
                          indicator: {
                            display: "none",
                          },
                        }}
                      />
                    </div>
                    <div>
                      <RightBarInput
                        mode={mode}
                        wallet={wallet || { usdt: 0, ethereum: 0 }}
                        selectedBuy={selectedBuy}
                        onTrade={handleTrade}
                        onLimitOrder={handleLimitOrder}
                        positions={positions || []}
                        limitOrders={limitOrders || []}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="w-full bg-gray-800/50 rounded-2xl backdrop-blur-sm border border-gray-700/50 hover:border-gray-600/50 transition-all duration-300 p-6">
              <h2 className="text-2xl font-bold text-white mb-6">
                <span className="bg-gradient-to-r from-blue-400 to-purple-400 bg-clip-text text-transparent">
                  {t("spot.history")}
                </span>
              </h2>
              {!spotHistory || spotHistory.length === 0 ? (
                <p className="text-gray-300">{t("spot.historyEmpty")}</p>
              ) : (
                <div style={{ overflowX: "auto", width: "100%" }}>
                  <Table
                    style={{
                      minWidth: "600px",
                      width: "100%",
                      tableLayout: "auto",
                    }}
                  >
                    <thead>
                      <tr>
                        <th
                          style={{
                            color: "white",
                            padding: "8px 12px",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {t("common.type")}
                        </th>
                        <th
                          style={{
                            color: "white",
                            padding: "8px 12px",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {t("common.price")}
                        </th>
                        <th
                          style={{
                            color: "white",
                            padding: "8px 12px",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {t("spot.quantity")}
                        </th>
                        <th
                          style={{
                            color: "white",
                            padding: "8px 12px",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {t("spot.amount")}
                        </th>
                        <th
                          style={{
                            color: "white",
                            padding: "8px 12px",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {t("futures.pnl")}
                        </th>
                        <th
                          style={{
                            color: "white",
                            padding: "8px 12px",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {t("common.created")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {spotHistory
                        .slice()
                        .sort(
                          (a, b) =>
                            new Date(b.createdAt).getTime() -
                            new Date(a.createdAt).getTime()
                        )
                        .map((row) => {
                          const pnlColor =
                            (row.pnl || 0) >= 0 ? "#16a34a" : "#dc2626";
                          return (
                            <tr key={row.id}>
                              <td
                                style={{
                                  color:
                                    row.type === "BUY" ? "#16a34a" : "#dc2626",
                                  padding: "8px 12px",
                                  whiteSpace: "nowrap",
                                  minWidth: "80px",
                                  textAlign: "center",
                                }}
                              >
                                {row.type}
                              </td>
                              <td
                                style={{
                                  color: "white",
                                  padding: "8px 12px",
                                  whiteSpace: "nowrap",
                                  minWidth: "80px",
                                  textAlign: "center",
                                }}
                              >
                                {row.price.toFixed(2)}
                              </td>
                              <td
                                style={{
                                  color: "white",
                                  padding: "8px 12px",
                                  whiteSpace: "nowrap",
                                  minWidth: "80px",
                                  textAlign: "center",
                                }}
                              >
                                {row.quantity.toFixed(4)} ETH
                              </td>
                              <td
                                style={{
                                  color: "white",
                                  padding: "8px 12px",
                                  whiteSpace: "nowrap",
                                  minWidth: "80px",
                                  textAlign: "center",
                                }}
                              >
                                {row.total.toFixed(2)} USDT
                              </td>
                              <td
                                style={{
                                  color: pnlColor,
                                  fontWeight: 700,
                                  padding: "8px 12px",
                                  whiteSpace: "nowrap",
                                  minWidth: "80px",
                                  textAlign: "center",
                                }}
                              >
                                {(row.pnl || 0) >= 0 ? "+" : ""}
                                {(row.pnl || 0).toFixed(2)} USDT
                              </td>
                              <td
                                style={{
                                  color: "white",
                                  padding: "8px 12px",
                                  whiteSpace: "nowrap",
                                  minWidth: "80px",
                                  textAlign: "center",
                                }}
                              >
                                {new Date(row.createdAt).toLocaleDateString(
                                  localeCode,
                                  {
                                    day: "2-digit",
                                    month: "2-digit",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  }
                                )}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </Table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {mainTab === "trade" ? (
          <div className="flex flex-col lg:flex-row gap-6">
            <div className="w-full lg:w-1/2 bg-gray-800/50 rounded-2xl backdrop-blur-sm border border-gray-700/50 hover:border-gray-600/50 transition-all duration-300 p-4 lg:p-6">
              <h2 className="text-2xl font-bold text-white mb-6">
                <span className="bg-gradient-to-r from-green-400 to-emerald-400 bg-clip-text text-transparent">
                  {t("spot.openPositions")}
                </span>
              </h2>
              {positions?.filter((pos) => pos.quantity > 0).length === 0 ? (
                <p className="text-gray-300">{t("spot.noOpenPositions")}</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <thead>
                      <tr>
                        <th style={{ color: "white", minWidth: "60px" }}>
                          {t("common.type")}
                        </th>
                        <th style={{ color: "white", minWidth: "70px" }}>
                          {t("spot.mode")}
                        </th>
                        <th style={{ color: "white", minWidth: "80px" }}>
                          {t("common.price")}
                        </th>
                        <th style={{ color: "white", minWidth: "100px" }}>
                          {t("spot.quantity")}
                        </th>
                        <th style={{ color: "white", minWidth: "80px" }}>
                          {t("spot.amount")}
                        </th>
                        <th style={{ color: "white", minWidth: "100px" }}>
                          {t("futures.pnl")}
                        </th>

                        <th style={{ color: "white", minWidth: "120px" }}>
                          {t("spot.time")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {positions
                        ?.filter((pos) => pos.quantity > 0)
                        .map((position) => {
                          const entryValue = position.total;
                          const currentValue =
                            (position.total / position.price) * (Ethereum || 0);
                          const pnl = currentValue - entryValue;
                          const pnlPercent =
                            entryValue > 0 ? (pnl / entryValue) * 100 : 0;

                          return (
                            <tr key={position.id}>
                              <td
                                style={{
                                  color:
                                    position.type === "BUY"
                                      ? "#16a34a"
                                      : "#dc2626",
                                }}
                              >
                                {position.type}
                              </td>
                              <td style={{ color: "white" }}>
                                {position.mode}
                              </td>
                              <td style={{ color: "white" }}>
                                {position.price.toFixed(2)}
                              </td>
                              <td style={{ color: "white" }}>
                                {position.quantity.toFixed(2)} ETH
                              </td>
                              <td style={{ color: "white" }}>
                                {position.total.toFixed(2)} USDT
                              </td>
                              <td
                                style={{
                                  color: pnl >= 0 ? "#16a34a" : "#dc2626",
                                  fontWeight: "bold",
                                }}
                              >
                                {pnl >= 0 ? "+" : ""}
                                {pnl.toFixed(2)} USDT
                                <br />
                                <span
                                  style={{ fontSize: "0.8em", opacity: 0.8 }}
                                >
                                  ({pnlPercent >= 0 ? "+" : ""}
                                  {pnlPercent.toFixed(2)}%)
                                </span>
                              </td>

                              <td style={{ color: "white" }}>
                                {new Date(position.timestamp).toLocaleString(
                                  localeCode
                                )}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </Table>
                </div>
              )}
            </div>

            <div className="w-full lg:w-1/2 bg-gray-800/50 rounded-2xl backdrop-blur-sm border border-gray-700/50 hover:border-gray-600/50 transition-all duration-300 p-4 lg:p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold text-white">
                  <span className="bg-gradient-to-r from-blue-400 to-cyan-400 bg-clip-text text-transparent">
                    {t("spot.orders")}
                  </span>
                </h2>
              </div>
              <div className="mb-4 text-sm text-gray-400">
                {t("spot.currentPrice")}: {Ethereum?.toFixed(2)} USDT
              </div>

              {(() => {
                const activeOrders = (limitOrders || []).filter(
                  (o) => o.status === "PENDING"
                );
                if (!activeOrders.length) {
                  return (
                    <p className="text-gray-300">{t("spot.noActiveOrders")}</p>
                  );
                }
                return (
                  <div className="overflow-x-auto">
                    <Table>
                      <thead>
                        <tr>
                          <th style={{ color: "white", minWidth: "60px" }}>
                            {t("common.type")}
                          </th>
                          <th style={{ color: "white", minWidth: "90px" }}>
                            {t("spot.targetPrice")}
                          </th>
                          <th style={{ color: "white", minWidth: "100px" }}>
                            {t("spot.quantity")}
                          </th>
                          <th style={{ color: "white", minWidth: "80px" }}>
                            {t("spot.amount")}
                          </th>
                          <th style={{ color: "white", minWidth: "120px" }}>
                            {t("common.created")}
                          </th>
                          <th style={{ color: "white", minWidth: "100px" }}>
                            {t("spot.action")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeOrders.map((order) => (
                          <tr key={order.id}>
                            <td
                              style={{
                                color:
                                  order.type === "BUY" ? "#16a34a" : "#dc2626",
                              }}
                            >
                              {order.type}
                            </td>
                            <td style={{ color: "white" }}>
                              {order.targetPrice.toFixed(2)}
                            </td>
                            <td style={{ color: "white" }}>
                              {order.quantity.toFixed(2)} ETH
                            </td>
                            <td style={{ color: "white" }}>
                              {order.total.toFixed(2)} USDT
                            </td>
                            <td style={{ color: "white" }}>
                              {new Date(order.createdAt).toLocaleString(
                                localeCode
                              )}
                            </td>
                            <td>
                              <Button
                                size="xs"
                                color="red"
                                variant="outline"
                                onClick={() => cancelLimitOrder(order.id)}
                                loading={cancelLimitOrderMutation.isPending}
                              >
                                {t("spot.cancel")}
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </div>
                );
              })()}
            </div>
          </div>
        ) : (
          <div className="text-center py-12">
            <p className="text-gray-400 text-lg">{t("common.noData")}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default spotPage;
