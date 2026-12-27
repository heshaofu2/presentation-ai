import { type AnyPluginConfig } from "platejs";
import { createTPlatePlugin, type RenderNodeWrapper } from "platejs/react";

import PlaceHolderCard from "../custom-elements/placeholder-card";
import { isEmptyTextBlock } from "../utils/empty-text-block";

const placeHolderWrapper: RenderNodeWrapper<AnyPluginConfig> = (props) => {
  const { editor, element } = props;

  if (
    editor.api.isReadOnly() ||
    !editor.api.isEmpty() ||
    !isEmptyTextBlock(element)
  )
    return (props) => props.children;

  return (props) => <PlaceHolderCard {...props} />;
};

export const CustomPlaceholderPlugin = createTPlatePlugin({
  key: "customPlaceholder",
  render: {
    aboveNodes: placeHolderWrapper,
  },
});
