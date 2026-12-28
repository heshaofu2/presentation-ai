"use client";

import { cva } from "class-variance-authority";
import { useTranslations } from "next-intl";
import {
  PlateElement,
  useEditorRef,
  useReadOnly,
  type PlateElementProps,
} from "platejs/react";
import { useState } from "react";

import { cn } from "@/lib/utils";
import { getQuoteAuthor } from "../../utils/quote-author";
import { type TQuoteElement } from "../plugins/quote-plugin";

const quoteVariants = cva("relative my-3 w-full max-w-full overflow-hidden", {
  variants: {
    variant: {
      large: "flex flex-col items-center py-4 text-center",
      "sidequote-icon":
        "rounded-r-lg border-l-4 border-(--presentation-primary) bg-(--presentation-primary)/5 py-3 pr-4 pl-12",
      sidequote: "border-l-4 border-(--presentation-primary) py-2 pr-4 pl-4",
    },
  },
  defaultVariants: {
    variant: "large",
  },
});

const QuoteMark = ({
  className,
  flip = false,
}: {
  className?: string;
  flip?: boolean;
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={cn(
      "size-12 text-(--presentation-primary)/30",
      flip && "rotate-180",
      className,
    )}
  >
    <path d="M6.5 10c-.223 0-.437.034-.65.065.069-.232.14-.468.254-.68.114-.308.292-.575.469-.844.148-.291.409-.488.601-.737.201-.242.475-.403.692-.604.213-.21.492-.315.714-.463.232-.133.434-.28.65-.35l.539-.222.474-.197-.485-1.938-.597.144c-.191.048-.424.104-.689.171-.271.05-.56.187-.882.312-.317.143-.686.238-1.028.467-.344.218-.741.4-1.091.692-.339.301-.748.562-1.05.944-.33.358-.656.734-.909 1.162-.293.408-.492.856-.702 1.299-.19.443-.343.896-.468 1.336-.237.882-.343 1.72-.384 2.437-.034.718-.014 1.315.028 1.747.015.204.043.402.063.539l.025.168.026-.006A4.5 4.5 0 1 0 6.5 10zm11 0c-.223 0-.437.034-.65.065.069-.232.14-.468.254-.68.114-.308.292-.575.469-.844.148-.291.409-.488.601-.737.201-.242.475-.403.692-.604.213-.21.492-.315.714-.463.232-.133.434-.28.65-.35l.539-.222.474-.197-.485-1.938-.597.144c-.191.048-.424.104-.689.171-.271.05-.56.187-.882.312-.317.143-.686.238-1.028.467-.344.218-.741.4-1.091.692-.339.301-.748.562-1.05.944-.33.358-.656.734-.909 1.162-.293.408-.492.856-.702 1.299-.19.443-.343.896-.468 1.336-.237.882-.343 1.72-.384 2.437-.034.718-.014 1.315.028 1.747.015.204.043.402.063.539l.025.168.026-.006A4.5 4.5 0 1 0 17.5 10z" />
  </svg>
);

const QuoteIcon = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={cn("size-6 text-(--presentation-primary)", className)}
  >
    <path d="M6.5 10c-.223 0-.437.034-.65.065.069-.232.14-.468.254-.68.114-.308.292-.575.469-.844.148-.291.409-.488.601-.737.201-.242.475-.403.692-.604.213-.21.492-.315.714-.463.232-.133.434-.28.65-.35l.539-.222.474-.197-.485-1.938-.597.144c-.191.048-.424.104-.689.171-.271.05-.56.187-.882.312-.317.143-.686.238-1.028.467-.344.218-.741.4-1.091.692-.339.301-.748.562-1.05.944-.33.358-.656.734-.909 1.162-.293.408-.492.856-.702 1.299-.19.443-.343.896-.468 1.336-.237.882-.343 1.72-.384 2.437-.034.718-.014 1.315.028 1.747.015.204.043.402.063.539l.025.168.026-.006A4.5 4.5 0 1 0 6.5 10zm11 0c-.223 0-.437.034-.65.065.069-.232.14-.468.254-.68.114-.308.292-.575.469-.844.148-.291.409-.488.601-.737.201-.242.475-.403.692-.604.213-.21.492-.315.714-.463.232-.133.434-.28.65-.35l.539-.222.474-.197-.485-1.938-.597.144c-.191.048-.424.104-.689.171-.271.05-.56.187-.882.312-.317.143-.686.238-1.028.467-.344.218-.741.4-1.091.692-.339.301-.748.562-1.05.944-.33.358-.656.734-.909 1.162-.293.408-.492.856-.702 1.299-.19.443-.343.896-.468 1.336-.237.882-.343 1.72-.384 2.437-.034.718-.014 1.315.028 1.747.015.204.043.402.063.539l.025.168.026-.006A4.5 4.5 0 1 0 17.5 10z" />
  </svg>
);

interface QuoteAuthorProps {
  author: string;
  className: string;
  isReadOnly: boolean;
  prefix?: string;
  onChange: (author: string) => void;
}

function QuoteAuthor({
  author,
  className,
  isReadOnly,
  prefix = "",
  onChange,
}: QuoteAuthorProps) {
  const t = useTranslations("editor");
  const editor = useEditorRef();
  // Plate updates arrive after the native input event. Keep the caret and IME
  // composition in the input until the editor has received the committed text.
  const [draft, setDraft] = useState<string>();
  const value = draft ?? getQuoteAuthor(author);
  const hasAuthor = Boolean(value.trim());
  if (isReadOnly && !hasAuthor) return null;

  return (
    <div
      contentEditable={false}
      data-decor={hasAuthor || undefined}
      data-empty-quote-author={!hasAuthor || undefined}
      data-slate-void="true"
    >
      {isReadOnly ? (
        <p className={className}>{`${prefix}${value}`}</p>
      ) : (
        <input
          type="text"
          value={value}
          placeholder={t("authorName")}
          onFocus={() => editor.tf.blur()}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => {
            setDraft(e.target.value);
            if (!(e.nativeEvent as InputEvent).isComposing) {
              onChange(e.target.value);
            }
          }}
          onCompositionEnd={(e) => onChange(e.currentTarget.value)}
          onBlur={(e) => {
            if (draft !== undefined) onChange(e.target.value.trim());
            setDraft(undefined);
          }}
          className={cn(
            "border-none bg-transparent outline-none placeholder:font-normal placeholder:text-current/50 focus:underline focus:decoration-dotted focus:underline-offset-4",
            className,
          )}
          aria-label={t("quoteAuthor")}
        />
      )}
    </div>
  );
}

export function QuoteElement({
  element,
  children,
  className,
  ref,
  ...props
}: PlateElementProps<TQuoteElement>) {
  const readOnly = useReadOnly();
  const { variant = "large", author = "" } = element;

  const handleAuthorChange = (newAuthor: string) => {
    if (readOnly || newAuthor === author) return;

    const quotePath = props.editor.api.findPath(element);
    if (!quotePath) return;

    props.editor.tf.setNodes({ author: newAuthor }, { at: quotePath });
  };

  if (variant === "large") {
    return (
      <PlateElement
        ref={ref}
        element={element}
        className={cn(quoteVariants({ variant }), className)}
        {...props}
      >
        <div className="relative w-full max-w-3xl px-10">
          <QuoteMark className="absolute top-0 left-0 size-8" />

          <div className="flex flex-1 flex-col items-center">
            <blockquote className="font-serif text-xl text-(--presentation-foreground) italic md:text-2xl">
              {children}
            </blockquote>

            <QuoteAuthor
              author={author}
              className="mt-4 w-full text-center text-sm font-medium text-(--presentation-muted-foreground)"
              isReadOnly={readOnly}
              prefix="- "
              onChange={handleAuthorChange}
            />
          </div>

          <QuoteMark className="absolute top-0 right-0 size-8" flip />
        </div>
      </PlateElement>
    );
  }

  if (variant === "sidequote-icon") {
    return (
      <PlateElement
        ref={ref}
        element={element}
        className={cn(quoteVariants({ variant }), className)}
        {...props}
      >
        <QuoteIcon className="absolute top-3 left-4" />

        <blockquote className="text-base text-(--presentation-foreground) italic md:text-lg">
          {children}
        </blockquote>

        <QuoteAuthor
          author={author}
          className="mt-3 w-full text-sm font-semibold text-(--presentation-foreground)"
          isReadOnly={readOnly}
          onChange={handleAuthorChange}
        />
      </PlateElement>
    );
  }

  return (
    <PlateElement
      ref={ref}
      element={element}
      className={cn(quoteVariants({ variant: "sidequote" }), className)}
      {...props}
    >
      <blockquote className="text-base text-(--presentation-foreground)">
        {children}
      </blockquote>

      <QuoteAuthor
        author={author}
        className="mt-2 w-full text-sm text-(--presentation-muted-foreground)"
        isReadOnly={readOnly}
        prefix="- "
        onChange={handleAuthorChange}
      />
    </PlateElement>
  );
}
