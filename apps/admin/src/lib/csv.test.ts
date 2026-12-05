// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CSV_MIME, csvCell, downloadCsv, toCsv } from "./csv";

const BOM = "﻿";

describe("csvCell", () => {
  it.each<[string | number, string]>([
    ["Массаж", "Массаж"],
    [168000, "168000"],
    [0, "0"],
    [-5, "-5"],
    [Number.NaN, ""],
    ["=SUM(A1)", "'=SUM(A1)"],
    ["+7 700", "'+7 700"],
    ["-5", "'-5"],
    ["@cmd", "'@cmd"],
    ["\tx", "'\tx"],
    ["Спина; шея", '"Спина; шея"'],
    ['Массаж "Люкс"', '"Массаж ""Люкс"""'],
    ["a\nb", '"a\nb"'],
    ["=1;2", '"\'=1;2"'],
    ["\rx", '"\'\rx"'],
    ["\nx", '"\'\nx"'],
    ["＝1+1", "'＝1+1"],
    ["＋1", "'＋1"],
    ["－1", "'－1"],
    ["＠x", "'＠x"],
    ["a\rb", '"a\rb"'],
  ])("writes %j as %j", (value, expected) => {
    expect(csvCell(value)).toBe(expected);
  });
});

describe("toCsv", () => {
  it("joins cells with ; and ends every row with CRLF", () => {
    expect(toCsv([["a", 1], [], ["b"]])).toBe(`${BOM}a;1\r\n\r\nb\r\n`);
  });

  it("is only the BOM when there are no rows", () => {
    expect(toCsv([])).toBe(BOM);
  });
});

describe("downloadCsv", () => {
  const blobs: Blob[] = [];
  const clicked: HTMLAnchorElement[] = [];
  const revoke = vi.fn<(url: string) => void>();

  beforeEach(() => {
    vi.useFakeTimers();
    blobs.length = 0;
    clicked.length = 0;
    revoke.mockReset();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn((blob: Blob) => {
        blobs.push(blob);
        return "blob:test";
      }),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revoke,
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
  });

  it("saves the text as a CSV file through a temporary link", () => {
    const text = `${BOM}a;1\r\n`;
    downloadCsv("report.csv", text);

    expect(clicked).toHaveLength(1);
    expect(clicked[0]?.href).toBe("blob:test");
    expect(clicked[0]?.download).toBe("report.csv");
    expect(document.body.querySelector("a")).toBeNull();
    expect(blobs[0]?.type).toBe("text/csv;charset=utf-8");
    expect(CSV_MIME).toBe("text/csv;charset=utf-8");
    expect(blobs[0]?.size).toBe(new TextEncoder().encode(text).length);

    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(999);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith("blob:test");
  });
});
