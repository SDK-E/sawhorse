import {
  Autocomplete,
  Button,
  Checkbox,
  CheckboxGroup,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Radio,
  RadioGroup,
  SearchField,
  Select as Choice,
  SelectValue,
  useFilter,
} from "react-aria-components";
import { Below, given, Said, type FieldProps } from "./fields.tsx";
import { Floating } from "./overlay.tsx";
import { useSay, useTheme } from "./provider.tsx";
import { chooseShade, useShade } from "./shade.ts";

export interface Option {
  value: string;
  label: string;
  description?: string;
}
interface Choices extends FieldProps {
  /** Up to five stand open. More come as a list, from twelve on with a search. */
  options: readonly Option[];
}
export type SelectProps =
  | (Choices & { multiple?: false; value: string; onChange: (value: string) => void })
  | (Choices & {
      multiple: true;
      value: readonly string[];
      onChange: (value: string[]) => void;
    });

const OPEN = 5;
const SEARCH = 12;
/** Three short words stand beside each other. */
const isShort = (options: readonly Option[]): boolean =>
  options.length <= 3 &&
  options.every(({ description }) => !description) &&
  options.map(({ label }) => label).join("").length <= 24;

/** An empty value is a choice like the others where one of them stands for it: "Nobody yet". Else nothing is chosen. */
const markedOf = ({ value, options }: SelectProps): string | null =>
  options.find((one) => one.value === String(value))?.value ?? null;

/** One of several, or some with `multiple`. */
export function Select(props: SelectProps) {
  const { label, options } = props;
  if (options.length > OPEN) return <LongSelect {...props} />;
  const below = <Below {...props} />;
  if (props.multiple)
    return (
      <CheckboxGroup {...given(props)} value={[...props.value]} onChange={props.onChange}>
        <Label>{label}</Label>
        {options.map((option) => (
          <Checkbox key={option.value} value={option.value} className="s-option">
            <Said {...option} />
          </Checkbox>
        ))}
        {below}
      </CheckboxGroup>
    );
  const short = isShort(options);
  return (
    <RadioGroup {...given(props)} value={markedOf(props)} onChange={props.onChange}>
      <Label>{label}</Label>
      <div className={short ? "s-segments" : undefined}>
        {options.map((option) => (
          <Radio key={option.value} value={option.value} className={short ? "" : "s-option"}>
            {short ? option.label : <Said {...option} />}
          </Radio>
        ))}
      </div>
      {below}
    </RadioGroup>
  );
}

/** The same as a line that opens, however few there are. */
export function LongSelect(props: SelectProps) {
  const { label, options, multiple = false } = props;
  const change = (keys: unknown): void => {
    if (props.multiple) props.onChange((keys as unknown[]).map(String));
    else props.onChange(String(keys ?? ""));
  };
  return (
    <Choice
      {...given(props)}
      placeholder=" "
      selectionMode={multiple ? "multiple" : "single"}
      value={props.multiple ? [...props.value] : markedOf(props)}
      onChange={change}
    >
      <Label>{label}</Label>
      <Button className="s-box">
        <SelectValue>{({ selectedText }) => selectedText}</SelectValue>
        <span className="s-arrow" aria-hidden>
          ⌄
        </span>
      </Button>
      <Below {...props} />
      <Floating>
        <Options options={options} />
      </Floating>
    </Choice>
  );
}

/** What can be chosen, with a search once it is long. */
function Options({ options }: Pick<Choices, "options">) {
  const { strings } = useTheme();
  const { contains } = useFilter({ sensitivity: "base", ignorePunctuation: true });
  const list = (
    <ListBox
      className="s-options"
      items={options.map((option) => ({ ...option, id: option.value }))}
      renderEmptyState={() => <p className="s-muted">{strings.nothingFound}</p>}
    >
      {(option) => (
        <ListBoxItem textValue={option.label}>
          {option.label}
          {option.description && <small>{option.description}</small>}
        </ListBoxItem>
      )}
    </ListBox>
  );
  if (options.length < SEARCH) return list;
  return (
    <Autocomplete filter={contains}>
      <SearchField aria-label={strings.search} autoFocus>
        <Input className="s-box" placeholder={strings.search} />
      </SearchField>
      {list}
    </Autocomplete>
  );
}

/** Lets a visitor choose light, dark, or as their device is set. It is kept for the next time. */
export function DarkModePicker({ label }: { label?: string }) {
  const say = useSay();
  const options = [
    { value: "", label: say("As the device") },
    { value: "light", label: say("Light") },
    { value: "dark", label: say("Dark") },
  ];
  return (
    <Select
      {...{ options }}
      label={label ?? say("Light or dark")}
      value={useShade()}
      onChange={chooseShade}
    />
  );
}
