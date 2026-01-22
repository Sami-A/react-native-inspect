import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { safeStringify } from '../utils';
import { colors, fontSizes, radii, spacing } from './styles';

type DataBlockProps = {
  value?: unknown;
  emptyText?: string;
};

type ParsedValue =
  | { kind: 'empty' }
  | { kind: 'text'; text: string }
  | { kind: 'json'; data: unknown; label?: string };

const MAX_COLLAPSED_LINES = 8;

export function DataBlock({ value, emptyText = 'No data captured.' }: DataBlockProps) {
  const parsed = useMemo(() => parseValue(value), [value]);

  if (parsed.kind === 'empty') {
    return <Text style={styles.emptyText}>{emptyText}</Text>;
  }

  if (parsed.kind === 'text') {
    return (
      <View style={styles.textContainer}>
        <CollapsibleText text={parsed.text} />
      </View>
    );
  }

  return (
    <View style={styles.jsonContainer}>
      {parsed.label ? <Text style={styles.jsonLabel}>{parsed.label}</Text> : null}
      <JsonTree data={parsed.data} />
    </View>
  );
}

function JsonTree({ data }: { data: unknown }) {
  return <JsonNode value={data} depth={0} path="root" />;
}

function CollapsibleText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const displayText = useMemo(() => wrapLongString(text), [text]);
  const { previewText, shouldToggle } = useMemo(() => {
    const lines = displayText.split('\n');
    if (lines.length <= MAX_COLLAPSED_LINES) {
      return { previewText: displayText, shouldToggle: false };
    }

    return {
      previewText: lines.slice(0, MAX_COLLAPSED_LINES).join('\n'),
      shouldToggle: true,
    };
  }, [displayText]);

  return (
    <View>
      <Text selectable style={styles.text}>
        {expanded || !shouldToggle ? displayText : previewText}
      </Text>
      {shouldToggle ? (
        <Pressable onPress={() => setExpanded((prev) => !prev)}>
          <Text style={styles.toggleText}>{expanded ? 'Show less' : 'Show more'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

type JsonNodeProps = {
  label?: string;
  value: unknown;
  depth: number;
  path: string;
};

const MAX_CHILDREN_PREVIEW = 30;
const INDENT_PER_LEVEL = 12;
const MAX_INDENT = 36;

function JsonNode({ label, value, depth, path }: JsonNodeProps) {
  const isExpandable = value !== null && typeof value === 'object';
  const [expanded, setExpanded] = useState(depth === 0);
  const [showAll, setShowAll] = useState(false);

  const indent = Math.min(depth * INDENT_PER_LEVEL, MAX_INDENT);

  if (!isExpandable) {
    return (
      <View style={[styles.nodeRow, { marginLeft: indent }]}>
        {label ? <Text style={styles.nodeKey}>{label}</Text> : null}
        <Text selectable style={styles.nodeValue}>
          {formatPrimitive(value)}
        </Text>
      </View>
    );
  }

  const isArray = Array.isArray(value);
  const entries = isArray ? value : Object.entries(value as Record<string, unknown>);
  const count = entries.length;
  const summary = isArray ? `Array(${count})` : `Object(${count})`;
  const sliceCount = showAll ? count : Math.min(count, MAX_CHILDREN_PREVIEW);

  return (
    <View style={[styles.nodeBlock, { marginLeft: indent }]}>
      <Pressable
        onPress={() => setExpanded((prev) => !prev)}
        style={styles.nodeHeader}
      >
        <Text style={styles.nodeToggle}>{expanded ? 'v' : '>'}</Text>
        {label ? <Text style={styles.nodeKey}>{label}</Text> : null}
        <Text style={styles.nodeType}>{summary}</Text>
      </Pressable>
      {expanded ? (
        <View style={styles.nodeChildren}>
          {isArray
            ? (entries as unknown[]).slice(0, sliceCount).map((item, index) => (
                <JsonNode
                  key={`${path}.${index}`}
                  label={`${index}`}
                  value={item}
                  depth={depth + 1}
                  path={`${path}.${index}`}
                />
              ))
            : (entries as Array<[string, unknown]>).slice(0, sliceCount).map(([key, val]) => (
                <JsonNode
                  key={`${path}.${key}`}
                  label={key}
                  value={val}
                  depth={depth + 1}
                  path={`${path}.${key}`}
                />
              ))}
          {!showAll && count > sliceCount ? (
            <Pressable onPress={() => setShowAll(true)} style={styles.showMoreRow}>
              <Text style={styles.toggleText}>Show {count - sliceCount} more…</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function formatPrimitive(value: unknown): string {
  if (value === null) {
    return 'null';
  }

  if (value === undefined) {
    return 'undefined';
  }

  if (typeof value === 'string') {
    return `"${wrapLongString(value)}"`;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  if (typeof value === 'bigint') {
    return `${value}n`;
  }

  return safeStringify(value, 2);
}

function wrapLongString(value: string, chunkSize = 80): string {
  if (value.length <= chunkSize * 2) {
    return value;
  }

  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += chunkSize) {
    chunks.push(value.slice(i, i + chunkSize));
  }

  return chunks.join('\n');
}

function parseValue(value: unknown): ParsedValue {
  if (value === null || value === undefined) {
    return { kind: 'empty' };
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        const parsed = JSON.parse(trimmed);
        return parseStructured(parsed);
      } catch {
        return { kind: 'text', text: value };
      }
    }

    return { kind: 'text', text: value };
  }

  if (typeof value === 'object') {
    return parseStructured(value);
  }

  return { kind: 'text', text: String(value) };
}

function parseStructured(value: unknown): ParsedValue {
  if (!value || typeof value !== 'object') {
    return { kind: 'text', text: String(value) };
  }

  const record = value as Record<string, unknown>;
  const inspectType = typeof record.__inspectType === 'string' ? record.__inspectType : undefined;

  if (inspectType === 'FormData') {
    const entries = Array.isArray(record.entries) ? record.entries : [];
    const truncated = Boolean(record.truncated);
    const label = `FormData (${entries.length}${truncated ? '+' : ''} fields)`;
    return { kind: 'json', data: entries, label };
  }

  if (inspectType === 'Blob') {
    return { kind: 'json', data: record, label: 'Blob' };
  }

  if (inspectType === 'ArrayBuffer') {
    return { kind: 'json', data: record, label: 'ArrayBuffer' };
  }

  if (inspectType === 'ArrayBufferView') {
    return { kind: 'json', data: record, label: 'ArrayBufferView' };
  }

  return { kind: 'json', data: value };
}

const styles = StyleSheet.create({
  textContainer: {
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    padding: spacing.sm,
  },
  text: {
    color: colors.text,
    fontSize: fontSizes.sm,
    lineHeight: 18,
  },
  jsonContainer: {
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    padding: spacing.sm,
  },
  jsonLabel: {
    color: colors.muted,
    fontSize: fontSizes.xs,
    marginBottom: spacing.xs,
  },
  nodeBlock: {
    marginBottom: spacing.xs,
  },
  nodeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  nodeToggle: {
    color: colors.muted,
    fontSize: fontSizes.xs,
    width: 16,
  },
  nodeKey: {
    color: colors.text,
    fontSize: fontSizes.sm,
    fontWeight: '600',
    marginRight: spacing.xs,
    flexShrink: 1,
  },
  nodeType: {
    color: colors.muted,
    fontSize: fontSizes.sm,
    flexShrink: 1,
  },
  nodeChildren: {
    marginTop: spacing.xs,
  },
  nodeRow: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    marginBottom: spacing.xs,
  },
  nodeValue: {
    color: colors.text,
    fontSize: fontSizes.sm,
    lineHeight: 18,
    flexShrink: 1,
  },
  showMoreRow: {
    marginTop: spacing.xs,
  },
  toggleText: {
    color: colors.accent,
    fontSize: fontSizes.xs,
    fontWeight: '600',
    marginTop: spacing.xs,
  },
  emptyText: {
    color: colors.muted,
    fontSize: fontSizes.sm,
  },
});
