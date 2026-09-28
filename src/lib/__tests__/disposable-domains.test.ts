import { describe, expect, it } from "vitest";

import { isDisposableEmail } from "../disposable-domains";

describe("isDisposableEmail", () => {
  it("flags well-known throwaway providers", () => {
    expect(isDisposableEmail("someone@mailinator.com")).toBe(true);
    expect(isDisposableEmail("someone@yopmail.com")).toBe(true);
    expect(isDisposableEmail("someone@guerrillamail.com")).toBe(true);
    expect(isDisposableEmail("someone@10minutemail.com")).toBe(true);
    expect(isDisposableEmail("someone@sharklasers.com")).toBe(true);
    expect(isDisposableEmail("someone@getnada.com")).toBe(true);
  });

  it("flags provider subdomains", () => {
    expect(isDisposableEmail("someone@sub.mailinator.com")).toBe(true);
    expect(isDisposableEmail("someone@deep.sub.yopmail.com")).toBe(true);
  });

  it("matches case-insensitively", () => {
    expect(isDisposableEmail("Someone@Mailinator.COM")).toBe(true);
  });

  it("leaves ordinary mail providers alone", () => {
    expect(isDisposableEmail("sitaa@gmail.com")).toBe(false);
    expect(isDisposableEmail("ram.thapa@example.com")).toBe(false);
    expect(isDisposableEmail("user@notmailinator.example.org")).toBe(false);
  });

  it("leaves plus-addressed aliases alone", () => {
    expect(isDisposableEmail("you+tag@gmail.com")).toBe(false);
  });

  it("treats missing @ as not disposable", () => {
    expect(isDisposableEmail("not-an-email")).toBe(false);
    expect(isDisposableEmail("")).toBe(false);
  });
});
