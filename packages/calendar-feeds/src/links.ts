/** Where each calendar app takes an address to follow. */
export function linksOf(url: string, name: string): [string, string, string?][] {
  const webcal = url.replace(/^https?/, "webcal");
  const outlook = `calendar/0/addfromweb/?${new URLSearchParams({ url, name })}`;
  return [
    ["On this device", webcal, "Apple, Thunderbird and others"],
    ["Google Calendar", `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`],
    ["Outlook.com", `https://outlook.live.com/${outlook}`],
    ["Outlook at work or school", `https://outlook.office.com/${outlook}`],
  ];
}
