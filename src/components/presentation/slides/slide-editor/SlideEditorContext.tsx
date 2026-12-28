"use client";

import { readCardSelection } from "@/components/presentation/agent/card-selection";
import { useEditorRef } from "platejs/react";
import type React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";

import { type LayoutType } from "@/components/notebook/presentation/utils/parser";
import { type CardEditRequest } from "@/lib/presentation/card-edit-contract";
import { usePresentationState } from "@/states/presentation-state";
import {
  layoutMap,
  type ContentAlignment,
  type SlideUpdatePayload,
} from "./types";

const getPresentationState = usePresentationState.getState;

interface SlideEditorContextValue {
  // State
  slideId: string;
  isMenuOpen: boolean;
  setIsMenuOpen: (open: boolean) => void;
  showDeleteConfirm: boolean;
  setShowDeleteConfirm: (show: boolean) => void;
  aiInput: string;
  setAiInput: (input: string) => void;
  selectedLayout: number;
  setSelectedLayout: (layout: number) => void;

  // Callbacks
  onDuplicate?: () => void;
  onDelete?: () => void;
  dragListeners?: React.HTMLAttributes<HTMLElement>;

  // Derived state
  currentSlide:
    | ReturnType<typeof getPresentationState>["slides"][0]
    | undefined;
  currentTheme: string;
  currentThemeData: ReturnType<typeof getPresentationState>["customThemeData"];
  currentLayout: LayoutType;
  currentWidth: "S" | "M" | "L";
  currentAlignment: ContentAlignment;
  hasRootImage: boolean;

  // Actions
  updateSlide: (updates: SlideUpdatePayload) => void;
  handleImageEdit: () => void;
  handleLayoutChange: (idx: number) => void;
  handleMagicPrompt: (
    prompt: string,
    operation?: CardEditRequest["operation"],
  ) => void;
  handleAiSubmit: () => void;
  captureSelection: () => void;
}

const SlideEditorContext = createContext<SlideEditorContextValue | null>(null);

export function useSlideEditorContext() {
  const context = useContext(SlideEditorContext);
  if (!context) {
    throw new Error(
      "useSlideEditorContext must be used within SlideEditorProvider",
    );
  }
  return context;
}

interface SlideEditorProviderProps {
  slideId: string;
  dragListeners?: React.HTMLAttributes<HTMLElement>;
  onDuplicate?: () => void;
  onDelete?: () => void;
  children: React.ReactNode;
}

export function SlideEditorProvider({
  slideId,
  dragListeners,
  onDuplicate,
  onDelete,
  children,
}: SlideEditorProviderProps) {
  const openImageEditor = usePresentationState((s) => s.openImageEditor);
  const setCurrentSlideId = usePresentationState((s) => s.setCurrentSlideId);
  const setCardEditRequest = usePresentationState((s) => s.setCardEditRequest);
  const setActiveRightPanel = usePresentationState(
    (s) => s.setActiveRightPanel,
  );

  // Local state
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [aiInput, setAiInput] = useState("");

  // Helper to get current slide data on-demand
  const getCurrentSlideData = useCallback(() => {
    const { slides } = usePresentationState.getState();
    const currentSlide = slides.find((s) => s.id === slideId);
    return {
      currentSlide,
      currentLayout: currentSlide?.layoutType ?? "none",
      currentWidth: currentSlide?.width ?? "M",
      currentAlignment: currentSlide?.alignment ?? "start",
      hasRootImage: !!currentSlide?.rootImage?.url,
    };
  }, [slideId]);

  // Derived state from Zustand (non-reactive for theme)
  const currentTheme = usePresentationState.getState().theme;
  const currentThemeData = usePresentationState.getState().customThemeData;

  // Get initial slide data for selected layout initialization
  const initialSlideData = getCurrentSlideData();

  // Selected layout state
  const [selectedLayout, setSelectedLayout] = useState(
    initialSlideData.currentLayout === "vertical"
      ? 0
      : initialSlideData.currentLayout === "left"
        ? 2
        : initialSlideData.currentLayout === "right"
          ? 3
          : initialSlideData.currentLayout === "background"
            ? 4
            : 1,
  );

  // Actions
  const updateSlide = useCallback(
    (updates: SlideUpdatePayload) => {
      const { slides, setSlides } = usePresentationState.getState();
      const updatedSlides = slides.map((slide) => {
        if (slide.id === slideId) {
          return {
            ...slide,
            ...updates,
          };
        }
        return slide;
      });
      setSlides(updatedSlides);
    },
    [slideId],
  );

  const handleImageEdit = useCallback(() => {
    setCurrentSlideId(slideId);
    openImageEditor("generate");
  }, [openImageEditor, setCurrentSlideId, slideId]);

  const handleLayoutChange = useCallback(
    (idx: number) => {
      setSelectedLayout(idx);
      updateSlide({ layoutType: layoutMap[idx] });
    },
    [updateSlide],
  );

  const editor = useEditorRef(slideId);
  const selection = useRef<CardEditRequest["selection"]>(null);
  const captureSelection = () => {
    selection.current = readCardSelection(editor);
  };

  const handleMagicPrompt = useCallback(
    (prompt: string, operation: CardEditRequest["operation"] = "rewrite") => {
      const trimmedPrompt = prompt.trim();
      if (!trimmedPrompt) return;

      setCurrentSlideId(slideId);
      setCardEditRequest({
        id: crypto.randomUUID(),
        slideId,
        prompt: trimmedPrompt,
        operation,
        selection: selection.current,
      });
      setActiveRightPanel("agent");
    },
    [setActiveRightPanel, setCardEditRequest, setCurrentSlideId, slideId],
  );

  const handleAiSubmit = useCallback(() => {
    const trimmedInput = aiInput.trim();
    if (!trimmedInput) return;

    handleMagicPrompt(trimmedInput, "conversation");
    setAiInput("");
  }, [aiInput, handleMagicPrompt]);

  const value: SlideEditorContextValue = {
    slideId,
    isMenuOpen,
    setIsMenuOpen,
    showDeleteConfirm,
    setShowDeleteConfirm,
    aiInput,
    setAiInput,
    selectedLayout,
    setSelectedLayout,
    onDuplicate,
    onDelete,
    dragListeners,
    currentSlide: initialSlideData.currentSlide,
    currentTheme,
    currentThemeData,
    currentLayout: initialSlideData.currentLayout,
    currentWidth: initialSlideData.currentWidth,
    currentAlignment: initialSlideData.currentAlignment,
    hasRootImage: initialSlideData.hasRootImage,
    updateSlide,
    handleImageEdit,
    handleLayoutChange,
    handleMagicPrompt,
    handleAiSubmit,
    captureSelection,
  };

  return (
    <SlideEditorContext.Provider value={value}>
      {children}
    </SlideEditorContext.Provider>
  );
}
