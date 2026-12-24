import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  acceptDeclaration,
  collectButtons,
  findButtonData,
  loginSpec09Ticket04World,
  messagesSince,
  sendCallback,
  sendText,
  type Ticket04World,
} from "./spec-09-ticket-04-harness";

export * from "./spec-09-ticket-04-harness";
export { getWithSession } from "./spec-03-ticket-02-harness";

export const DEGREE_PROMPT = "مقطع تحصیلی خود را انتخاب کنید";
export const MAJOR_PROMPT = "نام رشته تحصیلی خود را وارد کنید";
export const TITLE_PROMPT = "عنوان پروپوزال خود را وارد کنید";
export const STUDENT_NAME_PROMPT = "نام و نام خانوادگی دانشجو را وارد کنید";

export const loginSpec09Ticket05World = loginSpec09Ticket04World;

function callbackDataOf(button: any): string {
  return button.callback_data ?? button.callbackData ?? button.data;
}

export function degreeButtons(messages: any[]) {
  return collectButtons(messages).filter((button) =>
    String(callbackDataOf(button) ?? "").startsWith("degree:"),
  );
}

export function degreeButtonLabels(messages: any[]) {
  return degreeButtons(messages).map((button) => button.text);
}

export function majorButtons(messages: any[]) {
  return collectButtons(messages).filter((button) =>
    String(callbackDataOf(button) ?? "").startsWith("major:"),
  );
}

export function findButtonDataContaining(messages: any[], substring: string) {
  const button = collectButtons(messages).find((candidate) =>
    String(callbackDataOf(candidate) ?? "").includes(substring),
  );
  if (!button) {
    throw new Error(`no button callback data contains "${substring}"`);
  }
  return callbackDataOf(button);
}

export async function advanceToDegreePrompt(
  world: Ticket04World,
  options: {
    chatId?: string;
    userId?: string;
    university?: string;
  } = {},
) {
  const chatId = options.chatId ?? CUSTOMER_CHAT;
  const userId = options.userId ?? CUSTOMER_USER;
  await acceptDeclaration(world, { chatId, userId });
  const mark = world.gateway.messages.length;
  await sendText(
    world,
    options.university ?? "دانشگاه تهران",
    chatId,
    userId,
  );
  return messagesSince(world, mark);
}

export async function reachMajorPrompt(
  world: Ticket04World,
  options: {
    chatId?: string;
    userId?: string;
    university?: string;
    degreeLabel?: string;
  } = {},
) {
  const chatId = options.chatId ?? CUSTOMER_CHAT;
  const userId = options.userId ?? CUSTOMER_USER;
  const degreeMessages = await advanceToDegreePrompt(world, options);
  const data = findButtonData(
    degreeMessages,
    options.degreeLabel ?? "دکتری حرفه‌ای",
  );
  const mark = world.gateway.messages.length;
  await sendCallback(world, data, chatId, userId);
  return {
    degreeMessages,
    majorMessages: messagesSince(world, mark),
    degreeData: data,
  };
}

export function armOrderLock(world: Ticket04World, hook: () => Promise<void>) {
  const repository = world.ordersRepository as any;
  const original = repository.lockById.bind(repository);
  let fired = false;
  repository.lockById = async (orderId: string) => {
    if (!fired) {
      fired = true;
      await hook();
    }
    return original(orderId);
  };
}
