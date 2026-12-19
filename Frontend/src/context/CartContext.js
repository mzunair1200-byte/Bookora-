import React, { createContext, useState } from 'react';
import { addToCart } from '../api/orders';

export const CartContext = createContext();

export const CartProvider = ({ children }) => {
  const [cartCount, setCartCount] = useState(0);

  const add = async (bookId, quantity) => {
    await addToCart(bookId, quantity);
    setCartCount(prev => prev + quantity);
  };

  return (
    <CartContext.Provider value={{ cartCount, add, setCartCount }}>
      {children}
    </CartContext.Provider>
  );
};
