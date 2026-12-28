import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Keyboard,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItem,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { serifFont } from "../constants/theme";
import type { PublicBookTocEntry } from "../data/types";
import { useAppTheme } from "../hooks/useAppTheme";
import {
  getOrderedTocEntries,
  getTocEntryPage,
  hasTocEntryPage,
  toTitleCase,
} from "../lib/toc";

type TocRow = {
  entry: PublicBookTocEntry;
  order: number;
  title: string;
  page: number;
  isActive: boolean;
};

type TocSheetProps = {
  visible: boolean;
  onClose: () => void;
  entries: PublicBookTocEntry[];
  currentPage?: number;
  emptyMessage?: string;
  onSelectEntry: (page: number, entry: PublicBookTocEntry) => void;
};

export function TocSheet({
  visible,
  onClose,
  entries,
  currentPage,
  emptyMessage,
  onSelectEntry,
}: TocSheetProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const listRef = useRef<FlatList<TocRow>>(null);

  const orderedEntries = useMemo(() => getOrderedTocEntries(entries), [entries]);

  const activeOrder = useMemo(() => {
    if (typeof currentPage !== "number") {
      return -1;
    }

    let lastMatch = -1;
    orderedEntries.forEach((entry, index) => {
      if (hasTocEntryPage(entry) && getTocEntryPage(entry) <= currentPage) {
        lastMatch = index;
      }
    });
    return lastMatch;
  }, [currentPage, orderedEntries]);

  const allRows = useMemo<TocRow[]>(
    () =>
      orderedEntries.map((entry, index) => ({
        entry,
        order: index,
        title: toTitleCase(entry.title),
        page: getTocEntryPage(entry),
        isActive: hasTocEntryPage(entry) && index === activeOrder,
      })),
    [activeOrder, orderedEntries],
  );

  const isSearching = query.trim().length > 0;
  const filteredRows = useMemo(() => {
    if (!isSearching) {
      return allRows;
    }

    const normalized = query.trim().toLowerCase();
    return allRows.filter((row) => {
      const subtitle = row.entry.subtitle?.toLowerCase() ?? "";
      return row.title.toLowerCase().includes(normalized) || subtitle.includes(normalized);
    });
  }, [allRows, isSearching, query]);

  useEffect(() => {
    if (!visible) {
      setQuery("");
    }
  }, [visible]);

  useEffect(() => {
    if (!visible || isSearching || activeOrder < 0) {
      return;
    }

    const targetIndex = filteredRows.findIndex((row) => row.order === activeOrder);
    if (targetIndex < 0) {
      return;
    }

    const timer = setTimeout(() => {
      listRef.current?.scrollToIndex({
        index: targetIndex,
        animated: false,
        viewPosition: 0.4,
      });
    }, 120);

    return () => clearTimeout(timer);
  }, [activeOrder, filteredRows, isSearching, visible]);

  const handleScrollToIndexFailed = useCallback((info: { index: number }) => {
    setTimeout(() => {
      listRef.current?.scrollToIndex({
        index: info.index,
        animated: false,
        viewPosition: 0.4,
      });
    }, 80);
  }, []);

  const renderRow: ListRenderItem<TocRow> = ({ item }) => {
    const isSubEntry = (item.entry.level ?? 1) > 1;

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: item.isActive }}
        accessibilityLabel={item.title}
        onPress={() => onSelectEntry(item.page, item.entry)}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: item.isActive ? colors.tocItemActive : colors.tocItem },
          pressed && styles.pressed,
        ]}>
        <View
          style={[
            styles.rail,
            { backgroundColor: item.isActive ? colors.tocItemAccent : "transparent" },
          ]}
        />
        <View
          style={[
            styles.bottomStrip,
            {
              backgroundColor: colors.tocItemAccent,
              opacity: item.isActive ? 1 : 0.4,
            },
          ]}
        />
        <View style={[styles.main, isSubEntry && styles.subMain]}>
          <Text
            numberOfLines={2}
            style={[
              styles.title,
              { color: colors.text },
              isSubEntry && styles.subTitle,
              item.isActive && styles.activeTitle,
            ]}>
            {item.title}
          </Text>
          {item.entry.subtitle ? (
            <Text numberOfLines={2} style={[styles.summary, { color: colors.textMuted }]}>
              {item.entry.subtitle}
            </Text>
          ) : null}
        </View>
      </Pressable>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close table of contents"
        onPress={onClose}
        style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
        <Pressable
          onPress={() => {}}
          style={[
            styles.sheet,
            { backgroundColor: colors.tocSheet, paddingBottom: insets.bottom + 16 },
          ]}>
          <View style={[styles.handle, { backgroundColor: colors.accent, opacity: 0.5 }]} />

          <View style={styles.header}>
            <Text style={[styles.heading, { color: colors.text }]} numberOfLines={1}>
              Table of Contents
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close table of contents"
              onPress={onClose}
              hitSlop={8}
              style={({ pressed }) => [
                styles.closeButton,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                pressed && styles.pressed,
              ]}>
              <Ionicons name="close" size={19} color={colors.text} />
            </Pressable>
          </View>

          {orderedEntries.length > 0 ? (
            <View
              style={[
                styles.searchWrap,
                { backgroundColor: colors.tocSheet, borderColor: colors.border },
              ]}>
              <Ionicons name="search-outline" size={18} color={colors.textSubtle} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Find a topic"
                placeholderTextColor={colors.textSubtle}
                accessibilityLabel="Find a topic"
                returnKeyType="search"
                onSubmitEditing={Keyboard.dismiss}
                style={[styles.input, { color: colors.text }]}
              />
              {isSearching ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => setQuery("")}
                  hitSlop={8}
                  style={styles.clearIcon}>
                  <Ionicons name="close-circle" size={18} color={colors.textSubtle} />
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <FlatList
            ref={listRef}
            data={filteredRows}
            keyExtractor={(item) => `${item.order}-${item.title}`}
            renderItem={renderRow}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            onScrollToIndexFailed={handleScrollToIndexFailed}
            contentContainerStyle={styles.listContent}
            style={styles.list}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={[styles.emptyTitle, { color: colors.text }]}>
                  {isSearching ? "No topic found" : "TOC not available"}
                </Text>
                <Text style={[styles.emptyBody, { color: colors.textMuted }]}>
                  {isSearching
                    ? "Try a different spelling or a shorter phrase."
                    : emptyMessage ||
                      "This book does not have table of contents metadata yet. Use Go to jump to a known page."}
                </Text>
                {isSearching ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setQuery("")}
                    style={({ pressed }) => [
                      styles.clearButton,
                      { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                      pressed && styles.pressed,
                    ]}>
                    <Text style={[styles.clearButtonText, { color: colors.accentStrong }]}>
                      Clear search
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            }
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    maxHeight: "84%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 10,
    paddingHorizontal: 20,
    overflow: "hidden",
  },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 16,
  },
  heading: { flex: 1, fontFamily: serifFont, fontSize: 28, lineHeight: 34, fontWeight: "600" },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    minHeight: 46,
    marginTop: 16,
  },
  input: { flex: 1, minHeight: 46, fontSize: 14 },
  clearIcon: { padding: 4 },
  list: { flexShrink: 1 },
  listContent: { paddingTop: 12, paddingBottom: 12, gap: 8 },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 14,
    paddingLeft: 16,
    paddingRight: 14,
    borderRadius: 12,
    overflow: "hidden",
  },
  rail: {
    position: "absolute",
    left: 0,
    top: 8,
    bottom: 8,
    width: 3,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },
  bottomStrip: { position: "absolute", left: 0, right: 0, bottom: 0, height: 3 },
  main: { flex: 1, minWidth: 0, gap: 3 },
  subMain: { paddingLeft: 10 },
  title: { fontFamily: serifFont, fontSize: 17, lineHeight: 24 },
  subTitle: { fontSize: 15, lineHeight: 21 },
  activeTitle: { fontWeight: "700" },
  summary: { fontSize: 12, lineHeight: 18 },
  empty: { paddingVertical: 28, paddingHorizontal: 12, alignItems: "center", gap: 8 },
  emptyTitle: { fontFamily: serifFont, fontSize: 20, lineHeight: 26, fontWeight: "600" },
  emptyBody: { fontSize: 13, lineHeight: 20, textAlign: "center", maxWidth: 340 },
  clearButton: {
    marginTop: 6,
    minHeight: 38,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  clearButtonText: { fontSize: 12, fontWeight: "700", letterSpacing: 0.4, textTransform: "uppercase" },
  pressed: { opacity: 0.68 },
});
