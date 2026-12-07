/**
 * Serializable form description. Server pages build these (with dropdown options from the DB)
 * and pass them to the client <Form>, so every form in the app is rendered by one component.
 */
export type Option = { value: string; label: string; /** Second line in rich pickers. */ description?: string };

export type FieldConfig = {
  name: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "tel"
    | "url"
    | "number"
    | "password"
    | "textarea"
    | "select"
    | "multiselect"
    | "date"
    | "datetime"
    | "checkbox"
    | "search-select";
  options?: Option[];
  /** For "search-select": endpoint returning { data: Option[] } for ?q= */
  optionsUrl?: string;
  required?: boolean;
  placeholder?: string;
  help?: string;
  defaultValue?: string | number | boolean | string[];
  /** Only show (and submit) when another field has one of these values. */
  showIf?: { field: string; equals: string | string[]; and?: { field: string; equals: string | string[] } };
  /** Submit a single select as a one-item array (e.g. toUserIds). */
  asArray?: boolean;
  /** Textarea height in lines (default 3). */
  rows?: number;
  /** Take the whole row in two-column layouts. */
  wide?: boolean;
  /** Date/datetime must be in the future; optionally no further ahead than this many days. */
  future?: boolean;
  maxDaysAhead?: number;
  /** Date/datetime can't be in the future (e.g. "when did this happen"). */
  notFuture?: boolean;
  minLength?: number;
  maxLength?: number;
  /** Number limits. `min` defaults to 0 for numbers. */
  min?: number;
  max?: number;
  /** Whole numbers only. */
  integer?: boolean;
  /** Regex the trimmed text must match, with the message to show when it doesn't. */
  pattern?: string;
  patternMessage?: string;
  /** Password must have 8+ characters, a letter and a number (same rule as the server). */
  strongPassword?: boolean;
  /** Must equal another field (e.g. confirm password). */
  sameAs?: { field: string; message: string };
  /** Date/datetime/number must be after (or equal, with orEqual) another field's value. */
  after?: { field: string; message: string; orEqual?: boolean };
  /** Required only when another field has (or, with `not`, doesn't have) one of these values. */
  requiredWhen?: { field: string; equals: string | string[]; not?: boolean; message?: string };
  /** A person's name: not an email, not just digits. */
  personName?: boolean;
  /** Check phone/email for duplicates as the user types (lead forms). */
  checkDuplicate?: boolean;
};

export type FormAction = {
  /** API endpoint and HTTP method to send the JSON body to. */
  url: string;
  method?: "POST" | "PATCH" | "PUT" | "DELETE";
  /** Fixed values merged into the body (e.g. { action: "complete" }). */
  extra?: Record<string, unknown>;
  /** Where to go afterwards; "{id}" is replaced with the created record's _id. */
  redirect?: string;
  submitLabel?: string;
  /** Full-width submit button (e.g. sign-in form). */
  block?: boolean;
  /** Shown in place of the form after success (e.g. a temporary password). */
  showResult?: boolean;
};
