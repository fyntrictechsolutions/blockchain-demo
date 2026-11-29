
"use client";

import {
    createContext,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";

const CartContext = createContext(null);

export function getCartKey(item) {
    return item.cartKey || `${item.id}::${item.grade || item.steelGrade || ""}`;
}

export function CartProvider({ children }) {
    const [cartItems, setCartItems] = useState([]);
    const [cartLoaded, setCartLoaded] = useState(false);

    useEffect(() => {
        Promise.resolve().then(() => {
            let savedItems = [];
            try {
                const saved = localStorage.getItem("proofmesh-cart");
                savedItems = saved ? JSON.parse(saved) : [];
            } catch {
                savedItems = [];
            }
            setCartItems(Array.isArray(savedItems) ? savedItems : []);
            setCartLoaded(true);
        });
    }, []);

    useEffect(() => {
        if (!cartLoaded) return;
        localStorage.setItem(
            "proofmesh-cart",
            JSON.stringify(cartItems)
        );
    }, [cartItems, cartLoaded]);

    // 3. Add product to cart
    const addToCart = (product, quantity = 1) => {
        setCartItems((current) => {
            const cartKey = `${product.id}::${product.grade || product.steelGrade || ""}`;

            const found = current.find(
                (item) => getCartKey(item) === cartKey
            );

            return found
                ? current.map((item) =>
                    getCartKey(item) === cartKey
                        ? {
                            ...item,
                            quantity: Math.min(
                                100,
                                item.quantity + quantity
                            ),
                        }
                        : item
                )
                : [...current, { ...product, cartKey, quantity }];
        });
    };

    // 4. Update product quantity
    const updateQuantity = (id, quantity) => {
        setCartItems((current) =>
            current.map((item) =>
                getCartKey(item) === id
                    ? {
                        ...item,
                        quantity: Math.max(
                            1,
                            Number(quantity) || 1
                        ),
                    }
                    : item
            )
        );
    };

    // 5. Remove product from cart
    const removeFromCart = (id) => {
        setCartItems((current) =>
            current.filter((item) => getCartKey(item) !== id)
        );
    };

    // 6. Clear entire cart
    const clearCart = () => {
        setCartItems([]);
    };

    // 7. Calculate cart total
    const total = useMemo(
        () =>
            cartItems.reduce(
                (sum, item) =>
                    sum +
                    Number(item.pricePerTonne || 0) *
                    item.quantity,
                0
            ),
        [cartItems]
    );

    // 8. Provide cart data to components
    return (
        <CartContext.Provider
            value={{
                cartItems,
                addToCart,
                updateQuantity,
                removeFromCart,
                clearCart,
                total,
            }}
        >
            {children}
        </CartContext.Provider>
    );
}

// 9. Custom hook
export function useCart() {

    const value = useContext(CartContext);

    if (!value) {
        throw new Error(
            "useCart must be used inside CartProvider"
        );
    }

    return value;
}
