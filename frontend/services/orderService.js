import { apiRequest } from "./api";
import { DEMO_MODE } from "./dataMode";
import {
  createDemoOrder,
  deleteDemoOrder,
  deliverDemoOrder,
  getDemoOrders,
  getDemoPassport,
  updateDemoOrder,
} from "./demoDataService";

export const createOrder = (items, token, deliveryAddress) =>
  DEMO_MODE
    ? Promise.resolve(createDemoOrder(items, deliveryAddress))
    : apiRequest("/api/orders/", {
    method: "POST",
    body: { items },
    token,
  });

export const getOrders = (token) =>
  DEMO_MODE
    ? Promise.resolve(getDemoOrders())
    : apiRequest("/api/orders/", {
    token,
  });

export const deliverOrder = (orderId, token) =>
  DEMO_MODE
    ? Promise.resolve(deliverDemoOrder(orderId))
    : apiRequest(`/api/orders/${encodeURIComponent(orderId)}/deliver/`, {
    method: "POST",
    token,
  });

export const cancelOrder = (orderId, token) =>
  DEMO_MODE
    ? Promise.reject(
        new Error("Order cancellation requires the configured inventory API."),
      )
    : apiRequest(`/api/orders/${encodeURIComponent(orderId)}/cancel/`, {
        method: "POST",
        token,
      });

export const getPassport = (batchCode) =>
  DEMO_MODE
    ? Promise.resolve(getDemoPassport(batchCode))
    : apiRequest(`/api/passport/${encodeURIComponent(batchCode)}/`);

export const updateOrder = (orderId, changes) =>
  DEMO_MODE
    ? Promise.resolve(updateDemoOrder(orderId, changes))
    : Promise.reject(
        new Error("Order editing is not supported by the configured API."),
      );

export const deleteOrder = (orderId) =>
  DEMO_MODE
    ? Promise.resolve(deleteDemoOrder(orderId))
    : Promise.reject(
        new Error("Order deletion is not supported by the configured API."),
      );
