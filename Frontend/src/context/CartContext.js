import React, { createContext, useState, useEffect, useCallback, useContext } from 'react';
import { getCart, addToCart, updateCartItem, removeCartItem } from '../api/orders';
import { AuthContext } from './AuthContext';

export const CartContext = createContext();

const EMPTY_CART = { items: [], item_count: 0, total_price: 0 };

// The server is the source of truth for the cart. Every action below returns the
// fresh cart from the API and stores it, so the badge and the cart screen never drift.
export const CartProvider = ({ children }) => {
  const { user } = useContext(AuthContext);
  const [cart, setCart] = useState(EMPTY_CART);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setCart(await getCart());
    } catch (e) {
      console.warn('Could not load cart', e?.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Load the cart when someone logs in; clear it when they log out
  useEffect(() => {
    if (user) refresh();
    else setCart(EMPTY_CART);
  }, [user, refresh]);

  const add = async (bookId, quantity = 1) => setCart(await addToCart(bookId, quantity));
  const setQuantity = async (bookId, quantity) => setCart(await updateCartItem(bookId, quantity));
  const remove = async (bookId) => setCart(await removeCartItem(bookId));
  const clear = () => setCart(EMPTY_CART); // after a successful checkout

  return (
    <CartContext.Provider
      value={{ cart, cartCount: cart.item_count, loading, refresh, add, setQuantity, remove, clear }}
    >
      {children}
    </CartContext.Provider>
  );
};
