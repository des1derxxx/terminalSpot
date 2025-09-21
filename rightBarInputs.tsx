import { Button, Input, Slider } from "@mantine/core";
import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { useMutation } from "@tanstack/react-query";
import api from "../../../lib/axios";
import classes from "./styles.module.css";
2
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
}

interface RightBarInputProps {
  mode: "limit" | "market";
  wallet: Wallet;
  selectedBuy: "BUY" | "SELL";
  onTrade: (
    newWallet: Wallet,
    position: Position | null,
    updatedPositions?: Position[]
  ) => void;
  onLimitOrder: (order: LimitOrder) => void;
  positions: Position[];
  limitOrders: LimitOrder[];
}

const RightBarInput = ({
  mode,
  wallet,
  selectedBuy,
  onTrade,
  onLimitOrder,
  positions,
  limitOrders,
}: RightBarInputProps) => {
  const { Ethereum, wsStatus } = useSelector((state: any) => state.cryptoPrice);
  const [price, setPrice] = useState<number>(0); // For market orders (USDT or ETH)
  const [priceCryptoLimit, setPriceCryptoLimit] = useState<number>(
    Ethereum || 0
  ); // Target price for limit orders
  const [quantityLimit, setQuantityLimit] = useState<number>(0); // ETH quantity for limit orders
  const [priceOrderLimit, setPriceOrderLimit] = useState<number>(0); // Total USDT for limit orders
  const [isUpdatingFromETH, setIsUpdatingFromETH] = useState(false);
  const [isUpdatingFromUSDT, setIsUpdatingFromUSDT] = useState(false);
  const [isFirstRender, setIsFirstRender] = useState(true);
  const [cryptoPrices, setCryptoPrices] = useState({
    BTCUSDT: 0,
    ETHUSDT: 0,
  });
  const [error, setError] = useState<string | null>(null);

  // const socket = io(`http://localhost:3001`);
  // socket.on("binance-update", (data: any) => {
  //   setCryptoPrices(data);
  // });

  useEffect(() => {
    if (isFirstRender && Ethereum > 0) {
      setPriceCryptoLimit(Ethereum);
      setIsFirstRender(false);
    }
  }, [Ethereum, isFirstRender]);

  useEffect(() => {
    if (quantityLimit > 0 && Ethereum > 0 && !isUpdatingFromUSDT) {
      const usdtValue = quantityLimit * Ethereum;
      setPriceOrderLimit(usdtValue);
    }
  }, [quantityLimit, Ethereum, isUpdatingFromUSDT]);

  useEffect(() => {
    setPrice(0);
    setQuantityLimit(0);
    setPriceOrderLimit(0);
  }, [selectedBuy, mode]);

  const handleETHChange = (ethValue: number) => {
    if (isUpdatingFromUSDT) return;
    if (ethValue < 0) ethValue = 0;
    if (selectedBuy === "SELL" && ethValue > wallet.ethereum) {
      ethValue = wallet.ethereum;
    }

    setIsUpdatingFromETH(true);
    setQuantityLimit(ethValue);

    if (ethValue > 0 && priceCryptoLimit > 0) {
      const usdtValue = ethValue * priceCryptoLimit;
      setPriceOrderLimit(usdtValue);
    } else {
      setPriceOrderLimit(0);
    }

    setTimeout(() => setIsUpdatingFromETH(false), 0);
  };

  const handleUSDTChange = (usdtValue: number) => {
    if (isUpdatingFromETH) return;
    if (usdtValue < 0) usdtValue = 0;
    if (selectedBuy === "BUY" && usdtValue > wallet.usdt) {
      usdtValue = wallet.usdt;
    }

    setIsUpdatingFromUSDT(true);
    setPriceOrderLimit(usdtValue);

    if (usdtValue > 0 && priceCryptoLimit > 0) {
      const ethValue = usdtValue / priceCryptoLimit;
      setQuantityLimit(ethValue);
    } else {
      setQuantityLimit(0);
    }

    setTimeout(() => setIsUpdatingFromUSDT(false), 0);
  };

  const handleSliderChange = (value: number) => {
    if (selectedBuy === "SELL") {
      handleETHChange(value);
    } else {
      handleUSDTChange(value);
    }
  };

  const marketTradeMutation = useMutation({
    mutationFn: ({ type, amount }: { type: "BUY" | "SELL"; amount: number }) =>
      api.post("/trade/market", { type, amount }).then((res) => res.data),
    onSuccess: (
      data: {
        wallet: Wallet;
        positionId?: string;
        updatedPositions?: Position[];
      },
      variables: { type: "BUY" | "SELL"; amount: number }
    ) => {
      setError(null);
      setPrice(0);

      if (data.positionId) {
        onTrade(
          data.wallet,
          {
            id: data.positionId,
            walletId: "",
            type: "BUY",
            mode: "MARKET",
            price: Ethereum || 0,
            quantity: variables.amount / (Ethereum || 1),
            total: variables.amount,
            timestamp: new Date(),
          },
          undefined
        );
      } else if (data.updatedPositions) {
        onTrade(data.wallet, null, data.updatedPositions);
      } else {
        onTrade(data.wallet, null);
      }
    },
    onError: (error: any) => {
      setError(
        error.response?.data?.message || "Failed to execute market trade"
      );
    },
  });

  const limitOrderMutation = useMutation({
    mutationFn: ({
      type,
      targetPrice,
      quantity,
    }: {
      type: "BUY" | "SELL";
      targetPrice: number;
      quantity: number;
    }) =>
      api
        .post("/trade/limit", {
          type,
          targetPrice,
          quantity,
        })
        .then((res) => res.data),
    onSuccess: (data: { wallet: Wallet; limitOrder: LimitOrder }) => {
      setError(null);
      onTrade(data.wallet, null);
      onLimitOrder(data.limitOrder);
      setQuantityLimit(0);
      setPriceOrderLimit(0);
      setPriceCryptoLimit(Ethereum);
    },
    onError: (error: any) => {
      setError(error.response?.data?.message || "Failed to create limit order");
    },
  });

  const handleTrade = () => {
    setError(null);
    if (mode === "market") {
      if (selectedBuy === "BUY" && price > 0 && price <= wallet.usdt) {
        marketTradeMutation.mutate({ type: "BUY", amount: price });
      } else if (
        selectedBuy === "SELL" &&
        price > 0 &&
        price <= wallet.ethereum
      ) {
        marketTradeMutation.mutate({ type: "SELL", amount: price });
      } else {
        setError("Invalid amount or insufficient funds");
      }
    } else if (mode === "limit") {
      if (
        selectedBuy === "BUY" &&
        priceOrderLimit > 0 &&
        priceOrderLimit <= wallet.usdt &&
        priceCryptoLimit > 0
      ) {
        limitOrderMutation.mutate({
          type: "BUY",
          targetPrice: priceCryptoLimit,
          quantity: quantityLimit,
        });
      } else if (
        selectedBuy === "SELL" &&
        quantityLimit > 0 &&
        quantityLimit <= wallet.ethereum &&
        priceCryptoLimit > 0
      ) {
        limitOrderMutation.mutate({
          type: "SELL",
          targetPrice: priceCryptoLimit,
          quantity: quantityLimit,
        });
      } else {
        setError("Invalid limit order parameters or insufficient funds");
      }
    }
  };

  if (mode === "limit") {
    return (
      <div className="flex flex-col w-full">
        <div className="flex p-2 justify-center items-center">
          <div className="flex flex-col w-full bg-gray-700 rounded-2xl mt-6">
            {error && <div className="text-red-500 px-8 py-2">{error}</div>}
            <div className="flex justify-between mt-8 text-gray-300 font-semibold px-8">
              <span>Доступно средств:</span>
              <span>
                {selectedBuy === "BUY"
                  ? `${wallet.usdt} USDT`
                  : `${wallet.ethereum} ETH`}
              </span>
            </div>
            <div className="py-4 px-24">
              <Input
                type="number"
                placeholder="Цена за ETH"
                radius="xl"
                classNames={{ input: classes.input }}
                value={priceCryptoLimit ? priceCryptoLimit : ""}
                onChange={(e) =>
                  setPriceCryptoLimit(Number(e.target.value) || 0)
                }
              />
            </div>
            <div className="py-4 px-26">
              <Input
                type="number"
                placeholder="Количество"
                radius="xl"
                classNames={{ input: classes.input }}
                rightSection={
                  <span
                    style={{
                      display: "inline-block",
                      minWidth: 36,
                      textAlign: "right",
                    }}
                  >
                    ETH
                  </span>
                }
                rightSectionWidth={64}
                value={quantityLimit ? quantityLimit : ""}
                onChange={(e) => handleETHChange(Number(e.target.value) || 0)}
              />
              <div className="py-2">
                <Slider
                  color="lime"
                  min={0}
                  max={selectedBuy === "BUY" ? wallet.usdt : wallet.ethereum}
                  step={0.01}
                  defaultValue={0}
                  value={
                    selectedBuy === "BUY" ? priceOrderLimit : quantityLimit
                  }
                  onChange={handleSliderChange}
                />
                <span className="text-white font-semibold flex justify-center items-center">
                  {selectedBuy === "BUY"
                    ? `${priceOrderLimit} USDT`
                    : `${quantityLimit} ETH`}
                </span>
              </div>
            </div>
            <div className="py-4 px-24">
              <Input
                rightSection={
                  <span
                    style={{
                      display: "inline-block",
                      minWidth: 36,
                      textAlign: "right",
                    }}
                  >
                    USDT
                  </span>
                }
                rightSectionWidth={64}
                type="number"
                placeholder="Стоимость ордера"
                radius="xl"
                classNames={{ input: classes.input }}
                value={priceOrderLimit ? priceOrderLimit : ""}
                onChange={(e) => handleUSDTChange(Number(e.target.value) || 0)}
              />
            </div>

            <div className="py-8 px-12">
              {selectedBuy === "BUY" && (
                <Button
                  color="green"
                  radius="xl"
                  fullWidth
                  onClick={handleTrade}
                  loading={limitOrderMutation.isPending}
                >
                  Создать лимитный ордер на покупку
                </Button>
              )}
              {selectedBuy === "SELL" && (
                <Button
                  color="red"
                  radius="xl"
                  fullWidth
                  onClick={handleTrade}
                  loading={limitOrderMutation.isPending}
                >
                  Создать лимитный ордер на продажу
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  } else if (mode === "market") {
    return (
      <div className="flex flex-col w-full bg-gray-700 rounded-2xl mt-6">
        {error && <div className="text-red-500 px-8 py-2">{error}</div>}
        <span className="text-white px-8 py-2">
          Текущая цена: {cryptoPrices.ETHUSDT} USDT
        </span>
        <div className="flex justify-between mt-8 text-gray-300 font-semibold px-8">
          <span>Доступно средств:</span>
          <span>
            {selectedBuy === "BUY"
              ? `${wallet.usdt} USDT`
              : `${wallet.ethereum} ETH`}
          </span>
        </div>
        <div className="px-12 py-8">
          <Input
            type="number"
            radius="xl"
            placeholder="Стоимость"
            classNames={{ input: classes.input }}
            rightSection={selectedBuy === "BUY" ? "USDT" : "ETH"}
            value={price ? price : ""}
            onChange={(e) => setPrice(Number(e.target.value) || 0)}
          />
        </div>
        <div className="px-8 py-4">
          <Slider
            color="lime"
            min={0}
            max={selectedBuy === "BUY" ? wallet.usdt : wallet.ethereum}
            step={0.01}
            defaultValue={0}
            value={price}
            onChange={setPrice}
          />
          <span className="text-white font-semibold flex justify-center items-center">
            {selectedBuy === "BUY" ? `${price} USDT` : `${price} ETH`}
          </span>
        </div>
        <div className="flex justify-center items-center px-12 py-12">
          {selectedBuy === "BUY" && (
            <Button
              color="green"
              radius="xl"
              fullWidth
              onClick={handleTrade}
              loading={marketTradeMutation.isPending}
            >
              Купить по рынку
            </Button>
          )}
          {selectedBuy === "SELL" && (
            <Button
              color="red"
              radius="xl"
              fullWidth
              onClick={handleTrade}
              loading={marketTradeMutation.isPending}
            >
              Продать по рынку
            </Button>
          )}
        </div>
      </div>
    );
  }
  return <div>default</div>;
};

export default RightBarInput;
