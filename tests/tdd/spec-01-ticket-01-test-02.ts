import { expect, it } from "vitest";
import { normalizePhoneNumber, parseTelegramUpdate } from "../../src/app/telegram-update";

function sharedPhone(phone_number: unknown) {
  const { update } = parseTelegramUpdate({
    update_id: 1,
    message: {
      chat: { id: 123 },
      from: { id: 123 },
      contact: { user_id: 123, phone_number },
    },
  });
  return normalizePhoneNumber(update!.contact!.phoneNumber);
}

it("recognizes the same Customer when Telegram shares international digits without +", () => {
  expect(sharedPhone("989121234567")).toBe("+989121234567");
  expect(sharedPhone("+98 912-1234567")).toBe("+989121234567");
  expect(normalizePhoneNumber("989121234567")).toBeNull();
});

it.each(["09121234567", "123", "1234567890123456", "98+9121234567", 989121234567])(
  "rejects a malformed Telegram contact phone: %s",
  (phone) => expect(sharedPhone(phone)).toBeNull(),
);
