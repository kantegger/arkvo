import { type ReactNode, type CSSProperties } from "react";
import { List, type RowComponentProps } from "react-window";

const VIRTUALIZE_THRESHOLD = 80;

interface VirtualListProps<T> {
  items: T[];
  itemHeight: number;
  maxHeight?: number;
  renderItem: (item: T, index: number) => ReactNode;
  keyExtractor: (item: T, index: number) => string;
  className?: string;
}

interface VirtualRowProps {
  items: unknown[];
  renderItem: (item: unknown, index: number) => ReactNode;
  keyExtractor: (item: unknown, index: number) => string;
}

function VirtualRow({ index, style, items, renderItem, keyExtractor }: RowComponentProps<VirtualRowProps>) {
  return (
    <div key={keyExtractor(items[index], index)} style={style}>
      {renderItem(items[index], index)}
    </div>
  );
}

export function VirtualList<T>({
  items,
  itemHeight,
  maxHeight = 600,
  renderItem,
  keyExtractor,
  className,
}: VirtualListProps<T>) {
  // Below threshold: render normally (no virtualization overhead)
  if (items.length < VIRTUALIZE_THRESHOLD) {
    return (
      <div className={className}>
        {items.map((item, index) => (
          <div key={keyExtractor(item, index)}>{renderItem(item, index)}</div>
        ))}
      </div>
    );
  }

  // Above threshold: virtualize
  const listHeight = Math.min(items.length * itemHeight, maxHeight);

  return (
    <div className={className}>
      <List
        rowCount={items.length}
        rowHeight={itemHeight}
        rowProps={{
          items: items as unknown[],
          renderItem: renderItem as (item: unknown, index: number) => ReactNode,
          keyExtractor: keyExtractor as (item: unknown, index: number) => string,
        }}
        overscanCount={10}
        style={{ height: listHeight, width: "100%" } as CSSProperties}
        rowComponent={VirtualRow}
      />
    </div>
  );
}
