/** What several folders use. Nothing here imports the rest of the project. */
export { LANGUAGES } from "./language";
export type { Language } from "./language";
export { NICKNAMES, nicknameText } from "./nicknames";
export type { Nickname } from "./nicknames";
export { QUESTION_CODES, QUESTIONS, questionText, sayingOf } from "./questions";
export type { QuestionCode, ReadyQuestion, Topic } from "./questions";
export { eyesOf, hairOf, questionAbout } from "./sayings";
export type { Color, Predicate } from "./sayings";
export { toWords } from "./words";
