
"use client";

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { DEMO_MODE } from "../services/dataMode";

const CartContext = createContext(null);

export function getCartKey(item) {
  const batchId = item.batchId ?? item.batch_id ?? "";

  return (
    item.cartKey ||
    (batchId
      ? `${item.id}::${batchId}::${item.grade || item.steelGrade || ""}`
      : `${item.id}::${item.grade || item.steelGrade || ""}`)
  );
}

export function CartProvider({ children }) {
  const [cartItems, setCartItems] = useState([]);
  const [cartLoaded, setCartLoaded] = useState(false);

  const cartItemsRef = useRef([]);

  // Keep React state and reference synchronized
  const replaceCartItems = useCallback((items) => {
    cartItemsRef.current = items;
    setCartItems(items);
  }, []);

  // Load saved cart from localStorage
  useEffect(() => {
    let savedItems = [];

    try {
      const saved = localStorage.getItem("proofmesh-cart");
      savedItems = saved ? JSON.parse(saved) : [];
    } catch {
      savedItems = [];
    }

    replaceCartItems(Array.isArray(savedItems) ? savedItems : []);
    setCartLoaded(true);
  }, [replaceCartItems]);

  // Save cart whenever it changes
  useEffect(() => {
    if (!cartLoaded) return;

    localStorage.setItem(
      "proofmesh-cart",
      JSON.stringify(cartItems)
    );
  }, [cartItems, cartLoaded]);

  // Add product to cart
  const addToCart = (product, quantity = 1) => {
    if (DEMO_MODE) {
      return {
        ok: false,
        error: "Live batch inventory is unavailable in demo mode.",
      };
    }

    const batchId = product.batchId ?? product.batch_id;

    const availableQuantity = Number(
      product.availableQuantity ??
      product.batch_available_quantity
    );

    const requestedQuantity = Number(quantity);

    if (!batchId) {
      return {
        ok: false,
        error: "Select a registered batch before adding this product.",
      };
    }

    if (
      !Number.isFinite(availableQuantity) ||
      availableQuantity <= 0
    ) {
      return {
        ok: false,
        error: "This batch has no available stock.",
      };
    }

    if (
      !Number.isFinite(requestedQuantity) ||
      requestedQuantity <= 0
    ) {
      return {
        ok: false,
        error: "Enter a valid order quantity.",
      };
    }

    const productWithBatch = {
      ...product,
      batchId: String(batchId),
      batchCode: product.batchCode || product.batch_code || "",
      availableQuantity,
      stockAvailable: true,
    };

    const cartKey = getCartKey(productWithBatch);
    const current = cartItemsRef.current;

    const found = current.find(
      (item) => getCartKey(item) === cartKey
    );

    const totalQuantity =
      (Number(found?.quantity) || 0) + requestedQuantity;

    if (totalQuantity > availableQuantity) {
      return {
        ok: false,
        error: `Only ${availableQuantity} tonnes are currently available in this batch.`,
      };
    }

    replaceCartItems(
      found
        ? current.map((item) =>
            getCartKey(item) === cartKey
              ? {
                  ...item,
                  ...productWithBatch,
                  cartKey,
                  quantity: totalQuantity,
                }
              : item
          )
        : [
            ...current,
            {
              ...productWithBatch,
              cartKey,
              quantity: requestedQuantity,
            },
          ]
    );

    return { ok: true };
  };

  // Update quantity. Zero does NOT remove the product.
  const updateQuantity = (id, quantity) => {
    const current = cartItemsRef.current;

    const item = current.find(
      (entry) => getCartKey(entry) === id
    );

    if (!item) {
      return {
        ok: false,
        error: "Cart item not found.",
      };
    }

    const requestedQuantity = Number(quantity);
    const availableQuantity = Number(item.availableQuantity);

    // Allow zero, but reject negative or invalid quantities.
    if (
      !Number.isFinite(requestedQuantity) ||
      requestedQuantity < 0
    ) {
      return {
        ok: false,
        error: "Enter a valid quantity.",
      };
    }

    // Check stock only when quantity is greater than zero.
    if (
      requestedQuantity > 0 &&
      (
        item.stockAvailable === false ||
        !Number.isFinite(availableQuantity) ||
        requestedQuantity > availableQuantity
      )
    ) {
      return {
        ok: false,
        error: "Order quantity cannot exceed this batch's available stock.",
      };
    }

    replaceCartItems(
      current.map((entry) =>
        getCartKey(entry) === id
          ? {
              ...entry,
              quantity: requestedQuantity,
            }
          : entry
      )
    );

    return { ok: true };
  };

  // Remove product only when Remove button is clicked
  const removeFromCart = (id) => {
    replaceCartItems(
      cartItemsRef.current.filter(
        (item) => getCartKey(item) !== id
      )
    );
  };

  // Remove all products
  const clearCart = () => {
    replaceCartItems([]);
  };

  // Refresh batch availability from backend
  const refreshCartAvailability = useCallback(
    (batches) => {
      const byId = new Map();
      const byCode = new Map();

      for (const batch of batches) {
        const id = batch.batchId ?? batch.id ?? batch.batch_id;
        const code = batch.batchCode ?? batch.batch_code;

        if (id !== undefined && id !== null) {
          byId.set(String(id), batch);
        }

        if (code) {
          byCode.set(String(code), batch);
        }
      }

      replaceCartItems(
        cartItemsRef.current.map((item) => {
          const batch =
            byId.get(
              String(item.batchId ?? item.batch_id ?? "")
            ) ||
            byCode.get(
              String(item.batchCode ?? item.batch_code ?? "")
            );

          if (!batch) {
            return {
              ...item,
              stockAvailable: false,
            };
          }

          const availableQuantity = Number(
            batch.availableQuantity ??
            batch.batch_available_quantity
          );

          return {
            ...item,

            batchId: String(
              batch.batchId ?? batch.id ?? batch.batch_id
            ),

            batchCode:
              batch.batchCode ??
              batch.batch_code ??
              item.batchCode,

            availableQuantity,

            originalQuantity:
              batch.originalQuantity ??
              batch.batch_quantity ??
              item.originalQuantity,

            orderedQuantity:
              batch.orderedQuantity ??
              batch.batch_ordered_quantity ??
              item.orderedQuantity,

            stockAvailable:
              Number.isFinite(availableQuantity) &&
              availableQuantity > 0,
          };
        })
      );
    },
    [replaceCartItems]
  );

  // Calculate cart total
  const total = useMemo(
    () =>
      cartItems.reduce(
        (sum, item) =>
          sum +
          Number(item.pricePerTonne || 0) *
          Number(item.quantity || 0),
        0
      ),
    [cartItems]
  );

  return (
    <CartContext.Provider
      value={{
        cartItems,
        cartLoaded,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        refreshCartAvailability,
        total,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const value = useContext(CartContext);

  if (!value) {
    throw new Error(
      "useCart must be used inside CartProvider"
    );
  }

  return value;
}
