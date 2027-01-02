/** The few words the parts say themselves, in English. */
export const english = {
  menu: "Menu",
  goToContent: "Go to the content",
  close: "Close",
  back: "Back",
  more: "More",
  search: "Search",
  all: "All",
  filter: "Filter",
  from: "from",
  to: "to",
  nothingFound: "Nothing found.",
  nothingYet: "Nothing here yet.",
  loading: "Loading",
  tryAgain: "Try again",
  chosen: (count: number): string => `${count} chosen`,
  choose: "Choose",
  chooseAll: "Choose all",
  moveIt: "Move",
  nothingHere: "There is nothing at this address.",
  unread: "New",
  yes: "Yes",
  no: "No",
  you: "You",
  send: "Send",
  allSteps: "All steps",
  lettersLeft: (count: number): string => `${count} letters left`,
  needed: "This is needed.",
  begun: "It has begun.",
  asked: "Somebody has to say yes first.",
  writeMessage: "Write a message",
  addFile: "Add a file",
  file: "File",
  whatCanYouDo: "What can you do for me?",
  newConversation: "New conversation",
  working: "Reading your message",
  needsYes: "I need your yes for this.",
  doIt: "Yes, do it",
  line: (at: number): string => `Line ${at}`,
  addLine: "Add a line",
  takeOut: "Take out",
  alongGo: "What belongs to it goes too:",
  moveUp: "Move up",
  mayBeDone: "It may have happened already. Do it again?",
  strangers:
    "It has read what strangers wrote, and that may have given it the idea. Do you want this?",
  stop: "Stop",
  allow: "Allow",
  ask: "Ask me",
  deny: "Never",
};

type Said = string | ((count: number) => string);
/** All of them through `say`, which knows another language. */
export const inWords = (say: (text: string) => string): UiStrings =>
  Object.fromEntries(
    Object.entries<Said>(english).map(([key, words]) => [
      key,
      typeof words === "string" ? say(words) : (count: number) => say(words(count)),
    ]),
  ) as UiStrings;

/** The words of the parts, to give them in another language. */
export type UiStrings = typeof english;
