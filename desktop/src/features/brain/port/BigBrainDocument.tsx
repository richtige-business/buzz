import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckSquare,
  Clock,
  Hash,
  List,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
  Tag,
  Trash2,
  Type,
  X,
} from "lucide-react";
import {
  type ComponentPropsWithoutRef,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Editor as MonacoEditor, type OnMount } from "@monaco-editor/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { isEditableBigBrainFile } from "@/features/brain/lib/editCortex";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

import { BIG_BRAIN_MARKDOWN_CLASS } from "./bigBrainPreview.tsx";
import type { BigBrainDocumentFileState } from "./bigBrainDocumentState.ts";
import type { BigBrainFile } from "./bigBrainProjection.ts";

export type BigBrainDocumentMode = "read" | "edit";
export type BigBrainPropertyType =
  | "text"
  | "number"
  | "checkbox"
  | "date"
  | "datetime"
  | "list"
  | "tags";
export type BigBrainPropertyValue = string | number | boolean | string[] | null;
export type BigBrainProperty = {
  key: string;
  type: BigBrainPropertyType;
  value: BigBrainPropertyValue;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/;
const REDUNDANT_SIGNATURE_PROPERTIES = new Set([
  "created_by_name",
  "created_by_type",
  "updated_by_name",
  "updated_by_type",
  "last_change_actor",
  "last_change_actor_name",
  "last_change_actor_type",
]);

const PROPERTY_TYPE_OPTIONS: readonly {
  type: BigBrainPropertyType;
  label: string;
}[] = [
  { type: "text", label: "Text" },
  { type: "number", label: "Number" },
  { type: "checkbox", label: "Checkbox" },
  { type: "date", label: "Date" },
  { type: "datetime", label: "Date & Time" },
  { type: "list", label: "List" },
  { type: "tags", label: "Tags" },
];

function unquote(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseScalar(raw: string): {
  type: BigBrainPropertyType;
  value: BigBrainPropertyValue;
} {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed.toLocaleLowerCase() === "null") {
    return { type: "text", value: null };
  }
  if (trimmed === "true") return { type: "checkbox", value: true };
  if (trimmed === "false") return { type: "checkbox", value: false };
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return { type: "number", value: Number(trimmed) };
  }
  if (DATETIME_RE.test(trimmed)) {
    return { type: "datetime", value: trimmed.replace(" ", "T") };
  }
  if (DATE_RE.test(trimmed)) return { type: "date", value: trimmed };
  return { type: "text", value: unquote(trimmed) };
}

function parseInlineList(raw: string): string[] {
  const inner = raw.trim().replace(/^\[/, "").replace(/\]$/, "").trim();
  if (!inner) return [];
  const items: string[] = [];
  let current = "";
  let depth = 0;
  let inString: '"' | "'" | null = null;
  for (const character of inner) {
    if (inString) {
      current += character;
      if (character === inString) inString = null;
      continue;
    }
    if (character === '"' || character === "'") {
      inString = character;
      current += character;
      continue;
    }
    if (character === "[" || character === "{") depth += 1;
    if (character === "]" || character === "}") depth -= 1;
    if (character === "," && depth === 0) {
      items.push(unquote(current));
      current = "";
      continue;
    }
    current += character;
  }
  if (current.trim() !== "") items.push(unquote(current));
  return items;
}

/** Exact property/body parser used by the source Big Brain editor. */
export function parseBigBrainDocument(content: string): {
  properties: BigBrainProperty[];
  body: string;
} {
  if (!content.startsWith("---")) return { properties: [], body: content };
  const lines = content.split("\n");
  if (lines[0]?.trim() !== "---") return { properties: [], body: content };
  let endIndex = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index]?.trim() === "---") {
      endIndex = index;
      break;
    }
  }
  if (endIndex === -1) return { properties: [], body: content };

  const properties: BigBrainProperty[] = [];
  let index = 1;
  while (index < endIndex) {
    const line = lines[index] ?? "";
    const match = line.match(/^([^:]+):(.*)$/);
    if (!match) {
      index += 1;
      continue;
    }
    const key = match[1]?.trim() ?? "";
    const valueRaw = match[2] ?? "";
    const blockListItems: string[] = [];
    let nextIndex = index + 1;
    while (nextIndex < endIndex && /^\s+-\s+/.test(lines[nextIndex] ?? "")) {
      blockListItems.push(
        unquote((lines[nextIndex] ?? "").replace(/^\s+-\s+/, "")),
      );
      nextIndex += 1;
    }

    if (blockListItems.length > 0) {
      properties.push({
        key,
        type: key === "tags" ? "tags" : "list",
        value: blockListItems,
      });
      index = nextIndex;
      continue;
    }

    const trimmedValue = valueRaw.trim();
    if (trimmedValue.startsWith("[") && trimmedValue.endsWith("]")) {
      properties.push({
        key,
        type: key === "tags" ? "tags" : "list",
        value: parseInlineList(trimmedValue),
      });
    } else {
      const parsed = parseScalar(trimmedValue);
      properties.push({
        key,
        type: key === "tags" ? "tags" : parsed.type,
        value: parsed.value,
      });
    }
    index += 1;
  }

  return {
    properties,
    body: lines
      .slice(endIndex + 1)
      .join("\n")
      .replace(/^\n+/, ""),
  };
}

function formatScalar(
  value: BigBrainPropertyValue,
  type: BigBrainPropertyType,
): string {
  if (value === null || value === undefined) return "";
  if (type === "checkbox") return value ? "true" : "false";
  if (type === "number" || type === "date" || type === "datetime") {
    return String(value);
  }
  const text = String(value);
  if (text === "" || /^\s*$/.test(text)) return "";
  if (/[:#[\]{},&*!|>'"%@`]/.test(text) || /^(true|false|null|\d)/.test(text)) {
    return `"${text.replaceAll('"', '\\"')}"`;
  }
  return text;
}

function formatInlineList(items: string[]): string {
  if (items.length === 0) return "[]";
  return `[${items.map((item) => formatScalar(item, "text")).join(", ")}]`;
}

/** Exact frontmatter serializer used by the source Big Brain editor. */
export function serializeBigBrainDocument(
  properties: readonly BigBrainProperty[],
  body: string,
): string {
  if (properties.length === 0) return body;
  const lines = ["---"];
  for (const property of properties) {
    if (property.type === "list" || property.type === "tags") {
      const items = Array.isArray(property.value) ? property.value : [];
      lines.push(`${property.key}: ${formatInlineList(items)}`);
    } else {
      lines.push(
        `${property.key}: ${formatScalar(property.value, property.type)}`,
      );
    }
  }
  lines.push("---");
  return `${lines.join("\n")}\n${body.replace(/^\n+/, "")}`;
}

export function updateBigBrainProperties(
  content: string,
  properties: readonly BigBrainProperty[],
): string {
  const { properties: existingProperties, body } =
    parseBigBrainDocument(content);
  const containsSignatureProperties = properties.some((property) =>
    REDUNDANT_SIGNATURE_PROPERTIES.has(property.key),
  );
  if (containsSignatureProperties) {
    return serializeBigBrainDocument(properties, body);
  }

  let visibleIndex = 0;
  const mergedProperties = existingProperties.flatMap((property) => {
    if (REDUNDANT_SIGNATURE_PROPERTIES.has(property.key)) return [property];
    const updated = properties[visibleIndex];
    visibleIndex += 1;
    return updated ? [updated] : [];
  });
  mergedProperties.push(...properties.slice(visibleIndex));
  return serializeBigBrainDocument(mergedProperties, body);
}

export function updateBigBrainBody(content: string, body: string): string {
  const { properties } = parseBigBrainDocument(content);
  return serializeBigBrainDocument(properties, body);
}

function convertPropertyValue(
  value: BigBrainPropertyValue,
  target: BigBrainPropertyType,
): BigBrainPropertyValue {
  if (target === "text") {
    if (Array.isArray(value)) return value.join(", ");
    return value === null ? "" : String(value);
  }
  if (target === "number") {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }
  if (target === "checkbox") {
    return value === true || value === "true" || value === 1;
  }
  if (target === "date" || target === "datetime") {
    return typeof value === "string" ? value : "";
  }
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || value.length === 0) return [];
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function openBigBrainEditorFromPreview(
  documentId: string,
  actions: {
    preview: (documentId: string) => void;
    openEditor: (documentId: string) => void;
  },
): void {
  actions.preview(documentId);
  actions.openEditor(documentId);
}

function TypeIcon({ type }: { type: BigBrainPropertyType }) {
  const iconClass = "size-3.5";
  if (type === "number") return <Hash className={iconClass} />;
  if (type === "checkbox") return <CheckSquare className={iconClass} />;
  if (type === "date") return <Calendar className={iconClass} />;
  if (type === "datetime") return <Clock className={iconClass} />;
  if (type === "list") return <List className={iconClass} />;
  if (type === "tags") return <Tag className={iconClass} />;
  return <Type className={iconClass} />;
}

function CommitInput({
  value,
  readOnly,
  type = "text",
  className,
  onCommit,
}: {
  value: string;
  readOnly: boolean;
  type?: ComponentPropsWithoutRef<"input">["type"];
  className?: string;
  onCommit: (value: string) => void;
}) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  return (
    <Input
      type={type}
      className={className}
      value={local}
      readOnly={readOnly}
      onChange={(event) => setLocal(event.target.value)}
      onBlur={() => local !== value && onCommit(local)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setLocal(value);
      }}
    />
  );
}

function ChipsEditor({
  values,
  isTag,
  readOnly,
  onChange,
}: {
  values: string[];
  isTag: boolean;
  readOnly: boolean;
  onChange: (values: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const commit = () => {
    if (readOnly) return;
    const value = draft.trim().replace(/^#/, "");
    if (!value || values.includes(value)) {
      setDraft("");
      return;
    }
    onChange([...values, value]);
    setDraft("");
  };
  return (
    <div className="flex min-h-8 flex-1 flex-wrap items-center gap-1 rounded-md border border-input/40 bg-background px-2 py-1">
      {values.map((value, index) => (
        <span
          key={value}
          className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs"
        >
          {isTag ? `#${value}` : value}
          {!readOnly && (
            <button
              type="button"
              aria-label={`Remove ${value}`}
              onClick={() =>
                onChange(
                  values.filter((_item, itemIndex) => itemIndex !== index),
                )
              }
            >
              <X className="size-3" />
            </button>
          )}
        </span>
      ))}
      {!readOnly && (
        <input
          className="min-w-16 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          value={draft}
          placeholder={values.length === 0 ? (isTag ? "#add" : "add") : ""}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault();
              commit();
            }
            if (event.key === "Backspace" && draft === "") {
              onChange(values.slice(0, -1));
            }
          }}
        />
      )}
    </div>
  );
}

function PropertyValueEditor({
  property,
  readOnly,
  onChange,
}: {
  property: BigBrainProperty;
  readOnly: boolean;
  onChange: (value: BigBrainPropertyValue) => void;
}) {
  if (property.type === "checkbox") {
    return (
      <label className="flex h-8 flex-1 items-center">
        <input
          type="checkbox"
          disabled={readOnly}
          checked={Boolean(property.value)}
          onChange={(event) => onChange(event.target.checked)}
        />
      </label>
    );
  }
  if (property.type === "list" || property.type === "tags") {
    return (
      <ChipsEditor
        values={Array.isArray(property.value) ? property.value : []}
        isTag={property.type === "tags"}
        readOnly={readOnly}
        onChange={onChange}
      />
    );
  }
  const inputType =
    property.type === "datetime" ? "datetime-local" : property.type;
  return (
    <CommitInput
      value={property.value === null ? "" : String(property.value)}
      readOnly={readOnly}
      type={inputType}
      className="h-8 flex-1"
      onCommit={(value) => {
        if (property.type === "number") {
          onChange(value === "" ? null : Number(value));
        } else {
          onChange(value);
        }
      }}
    />
  );
}

function PropertiesBlock({
  properties,
  readOnly,
  onChange,
}: {
  properties: readonly BigBrainProperty[];
  readOnly: boolean;
  onChange: (properties: BigBrainProperty[]) => void;
}) {
  const [openTypeMenu, setOpenTypeMenu] = useState<number | null>(null);
  const visible = properties.filter(
    (property) => !REDUNDANT_SIGNATURE_PROPERTIES.has(property.key),
  );
  const patch = (index: number, value: Partial<BigBrainProperty>) => {
    onChange(
      visible.map((property, itemIndex) =>
        itemIndex === index ? { ...property, ...value } : property,
      ),
    );
  };
  return (
    <section className="border-border border-b pb-5">
      <h2 className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">
        Properties
      </h2>
      <div className="space-y-1.5">
        {visible.map((property, index) => (
          <div
            className="group flex min-h-8 items-center gap-2"
            key={property.key}
          >
            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={readOnly}
                aria-label={`Change ${property.key} type`}
                onClick={() =>
                  setOpenTypeMenu(openTypeMenu === index ? null : index)
                }
              >
                <TypeIcon type={property.type} />
              </Button>
              {openTypeMenu === index && (
                <div className="absolute top-8 left-0 z-20 w-40 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg">
                  {PROPERTY_TYPE_OPTIONS.map((option) => (
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
                      key={option.type}
                      onClick={() => {
                        patch(index, {
                          type: option.type,
                          value: convertPropertyValue(
                            property.value,
                            option.type,
                          ),
                        });
                        setOpenTypeMenu(null);
                      }}
                    >
                      <TypeIcon type={option.type} />
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <CommitInput
              value={property.key}
              readOnly={readOnly}
              className="h-8 w-40 shrink-0 border-transparent bg-transparent px-2 text-muted-foreground hover:border-input/40"
              onCommit={(key) => {
                const trimmed = key.trim();
                if (trimmed) patch(index, { key: trimmed });
              }}
            />
            <PropertyValueEditor
              property={property}
              readOnly={readOnly}
              onChange={(value) => patch(index, { value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={readOnly}
              className="opacity-0 group-hover:opacity-100"
              aria-label={`Delete ${property.key}`}
              onClick={() =>
                onChange(
                  visible.filter((_property, itemIndex) => itemIndex !== index),
                )
              }
            >
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="mt-2 text-muted-foreground"
        disabled={readOnly}
        onClick={() => {
          const used = new Set(visible.map((property) => property.key));
          let key = "new property";
          let suffix = 1;
          while (used.has(key)) {
            suffix += 1;
            key = `new property ${suffix}`;
          }
          onChange([...visible, { key, type: "text", value: "" }]);
        }}
      >
        <Plus />
        Add property
      </Button>
    </section>
  );
}

function BigBrainMarkdown({ body }: { body: string }) {
  return (
    <div className={BIG_BRAIN_MARKDOWN_CLASS}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {body || "_Empty file._"}
      </ReactMarkdown>
    </div>
  );
}

export const BIG_BRAIN_MONACO_OPTIONS = {
  readOnly: false,
  minimap: { enabled: false },
  wordWrap: "on",
  fontSize: 14,
  automaticLayout: true,
  scrollBeyondLastLine: false,
  scrollbar: { vertical: "hidden", alwaysConsumeMouseWheel: false },
  lineNumbers: "off",
  renderLineHighlight: "none",
  padding: { top: 16, bottom: 16 },
} as const;

/** Monaco's built-in variants matching Buzz's current light or dark surface. */
export function getBigBrainMonacoTheme(isDark: boolean): "vs" | "vs-dark" {
  return isDark ? "vs-dark" : "vs";
}

function useBigBrainMonacoTheme(): "vs" | "vs-dark" {
  const [isDark, setIsDark] = useState(
    () =>
      typeof document !== "undefined" &&
      document.documentElement.classList.contains("dark"),
  );

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains("dark"));
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    sync();
    return () => observer.disconnect();
  }, []);

  return getBigBrainMonacoTheme(isDark);
}

export type BigBrainDocumentProps = {
  file: BigBrainFile;
  mode: BigBrainDocumentMode;
  documentState: BigBrainDocumentFileState;
  saving: boolean;
  saveError?: string | null;
  onModeChange: (mode: BigBrainDocumentMode) => void;
  onBackToGraph?: () => void;
  onDraftChange: (content: string) => void;
  onSave: () => void;
  onUseDisk: () => void;
  onOverwrite: () => void;
};

/** Source-faithful Big Brain document, properties and edit/save surface. */
export function BigBrainDocument({
  file,
  mode,
  documentState,
  saving,
  saveError,
  onModeChange,
  onBackToGraph,
  onDraftChange,
  onSave,
  onUseDisk,
  onOverwrite,
}: BigBrainDocumentProps) {
  const [editorBodyHeight, setEditorBodyHeight] = useState(480);
  const monacoTheme = useBigBrainMonacoTheme();
  const editable = isEditableBigBrainFile(file);
  useEffect(() => {
    if (!editable && mode === "edit") onModeChange("read");
  }, [editable, mode, onModeChange]);
  const parsed = useMemo(
    () => parseBigBrainDocument(documentState.draftContent),
    [documentState.draftContent],
  );
  const visibleProperties = useMemo(
    () =>
      parsed.properties.filter(
        (property) => !REDUNDANT_SIGNATURE_PROPERTIES.has(property.key),
      ),
    [parsed.properties],
  );
  const handleEditorMount: OnMount = (editor) => {
    const applyHeight = () =>
      setEditorBodyHeight(Math.max(320, editor.getContentHeight()));
    editor.onDidContentSizeChange(applyHeight);
    applyHeight();
  };
  const { dirty, conflict } = documentState;

  return (
    <section className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <header className="flex flex-wrap items-start gap-3 border-border border-b px-5 py-4">
        <div className="min-w-0 flex-1">
          {onBackToGraph && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ml-2 mb-2 text-muted-foreground"
              onClick={onBackToGraph}
            >
              <ArrowLeft />
              Back to Graph
            </Button>
          )}
          <p className="truncate text-muted-foreground text-xs">
            {file.moduleTitle} / {file.path}
          </p>
          <div className="mt-0.5 flex items-center gap-2">
            <h1 className="truncate font-semibold text-2xl tracking-tight">
              {file.name.replace(/\.md$/i, "")}
            </h1>
            {dirty && (
              <span
                className="size-2 rounded-full bg-primary"
                title="Unsaved changes"
              />
            )}
          </div>
          {conflict && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-destructive text-xs">
              <strong>Conflict detected</strong>
              <span className="min-w-48 flex-1">
                This file changed on disk after your local baseline. Save is
                blocked until you review it.
              </span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onUseDisk}
              >
                Use disk
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onOverwrite}
              >
                Overwrite
              </Button>
            </div>
          )}
          {saveError && (
            <p className="mt-2 text-destructive text-sm">{saveError}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-border bg-muted/40 p-0.5">
            <Button
              type="button"
              variant={mode === "read" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => onModeChange("read")}
            >
              <BookOpen />
              Read
            </Button>
            <Button
              type="button"
              variant={mode === "edit" ? "secondary" : "ghost"}
              size="sm"
              disabled={!editable}
              title={
                editable ? "Edit document" : "Relay documents are read-only"
              }
              onClick={() => onModeChange("edit")}
            >
              <Pencil />
              Edit
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={!dirty || saving || !editable}
            onClick={onSave}
          >
            {saving ? <LoaderCircle className="animate-spin" /> : <Save />}
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl px-6 py-6">
          <PropertiesBlock
            properties={visibleProperties}
            readOnly={mode !== "edit" || !editable}
            onChange={(properties) =>
              onDraftChange(
                updateBigBrainProperties(
                  documentState.draftContent,
                  properties,
                ),
              )
            }
          />
          {mode === "read" ? (
            <div className="pt-5">
              <BigBrainMarkdown body={parsed.body} />
            </div>
          ) : (
            <div className="mt-5 overflow-hidden rounded-lg border border-input/40 bg-card/20">
              <MonacoEditor
                language="markdown"
                theme={monacoTheme}
                height={editorBodyHeight}
                value={parsed.body}
                onChange={(value) =>
                  onDraftChange(
                    updateBigBrainBody(documentState.draftContent, value ?? ""),
                  )
                }
                onMount={handleEditorMount}
                options={{
                  ...BIG_BRAIN_MONACO_OPTIONS,
                  readOnly: !editable,
                }}
                wrapperProps={{
                  role: "group",
                  "aria-label": "Markdown document body",
                }}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
