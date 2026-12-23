import {
  assertUploadPathIsBounded,
  buildZip,
  cookieValue,
  deliverablePath,
  findCookie,
  FLASH_COOKIE,
  getOrderDetail,
  header,
  listUploadPaths,
  loginViaHttp,
  MAX_PACKAGE_BYTES,
  postUpload,
  SESSION_COOKIE,
  tempEntries,
  validPackageEntries,
} from "./spec-04-ticket-01-harness";
import { invoicesForOrder, makeRef, uploadOrderDeliverable } from "./spec-04-ticket-02-harness";
import {
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  deliveryJobsFor,
  expectDomainCode,
  finalPaymentScenario,
  LATER,
  makeDeliverableVersion,
  makeFinalPayment,
  makeInvoice,
  makeStateOrder,
  messagesSince,
  NOW,
  PACKAGE_FILE_NAME,
  READY_NOTICE_TEXT,
  READY_TIME,
  runDueTelegramJobs,
  seedDeliverable,
  settleWithDeliveryJob,
  stateSnapshot,
  successfulPaymentUpdate,
  textOf,
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DELIVERY_CHAT_ID,
} from "./spec-04-ticket-05-harness";

export {
  MAX_PACKAGE_BYTES,
  SESSION_COOKIE,
  assertUploadPathIsBounded,
  bindOrderCustomer,
  buildZip,
  cleanupCreatedTempDirs,
  cookieValue,
  createWorld,
  deliverablePath,
  deliveryJobsFor,
  expectDomainCode,
  findCookie,
  FLASH_COOKIE,
  getOrderDetail,
  header,
  invoicesForOrder,
  listUploadPaths,
  makeDeliverableVersion,
  makeFinalPayment,
  makeInvoice,
  makeRef,
  makeStateOrder,
  messagesSince,
  NOW,
  LATER,
  PACKAGE_FILE_NAME,
  READY_NOTICE_TEXT,
  READY_TIME,
  runDueTelegramJobs,
  seedDeliverable,
  settleWithDeliveryJob,
  stateSnapshot,
  successfulPaymentUpdate,
  tempEntries,
  textOf,
  uploadOrderDeliverable,
  validPackageEntries,
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DELIVERY_CHAT_ID,
  finalPaymentScenario,
};

export async function loggedInWorld(options: Record<string, any> = {}) {
  const world = createWorld(options);
  const login = await loginViaHttp(world as any);
  return { world, login };
}

export async function openOrderDetail(
  world: any,
  rawSessionToken: string,
  orderId: string,
) {
  return getOrderDetail(world, rawSessionToken, orderId);
}

export async function submitPackageUpload(
  world: any,
  rawSessionToken: string,
  orderId: string,
  input: Record<string, any> = {},
) {
  return postUpload(world, rawSessionToken, orderId, input);
}
