import { Ionicons } from "@expo/vector-icons";
import { useMemo } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItem,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { serifFont } from "../constants/theme";
import type { PublicBookTocEntry } from "../data/types";
import { useAppTheme } from "../hooks/useAppTheme";
import { getOrderedTocEntries, getTocEntryPage, hasTocEntryPage, toTitleCase } from "../lib/toc";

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
  const orderedEntries = useMemo(() => getOrderedTocEntries(entries), [entries]);

  const activeOrder = useMemo(() => {
    if (typeof currentPage !== "number") return -1;
    let lastMatch = -1;
    orderedEntries.forEach((entry, index) => {
      if (hasTocEntryPage(entry) && getTocEntryPage(entry) <= currentPage) {
        lastMatch = index;
      }
    });
    return lastMatch;
  }, [currentPage, orderedEntries]);

  const rows = useMemo<TocRow[]>(
    () => orderedEntries.map((entry, index) => ({
      entry,
      order: index,
      title: toTitleCase(entry.title),
      page: getTocEntryPage(entry),
      isActive: hasTocEntryPage(entry) && index === activeOrder,
    })),
    [activeOrder, orderedEntries],
  );

  const renderRow: ListRenderItem<TocRow> = ({ item }) => {
    const isSubEntry = (item.entry.level ?? 1) > 1;

    return (
      <View
        style={[
          styles.rowBorder,
          { backgroundColor: item.isActive ? colors.primaryButton : colors.tocItemAccent },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: item.isActive }}
          accessibilityLabel={item.title}
          onPress={() => onSelectEntry(item.page, item.entry)}
          style={[
            styles.row,
            { backgroundColor: item.isActive ? colors.primaryButton : colors.tocSheet },
          ]}
        >
          <View style={[styles.number, { backgroundColor: item.isActive ? colors.accent : colors.surfaceMuted }]}>
            <Text style={[styles.numberText, { color: item.isActive ? colors.primaryButton : colors.textMuted }]}>
              {item.order + 1}
            </Text>
          </View>
          <View style={[styles.copy, isSubEntry && styles.subCopy]}>
            <Text
              numberOfLines={2}
              style={[
                styles.title,
                { color: item.isActive ? colors.textOnDark : colors.text },
                isSubEntry && styles.subTitle,
              ]}
            >
              {item.title}
            </Text>
            {item.entry.subtitle ? (
              <Text numberOfLines={2} style={[styles.subtitle, { color: item.isActive ? colors.textOnDarkMuted : colors.textMuted }]}>
                {item.entry.subtitle}
              </Text>
            ) : null}
          </View>
          {item.isActive ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : null}
        </Pressable>
      </View>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close table of contents"
        onPress={onClose}
        style={[styles.backdrop, { backgroundColor: colors.scrim }]}
      >
        <Pressable
          onPress={() => {}}
          style={[styles.sheet, { backgroundColor: colors.tocSheet, paddingBottom: insets.bottom + 16 }]}
        >
          <View style={[styles.handle, { backgroundColor: colors.accent }]} />
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <Text style={[styles.heading, { color: colors.text }]}>Chapters</Text>
              <Text style={[styles.count, { color: colors.textMuted }]}>
                {rows.length} {rows.length === 1 ? "section" : "sections"}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close table of contents"
              onPress={onClose}
              hitSlop={8}
              style={({ pressed }) => [
                styles.closeButton,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="close" size={19} color={colors.text} />
            </Pressable>
          </View>

          <FlatList
            data={rows}
            keyExtractor={(item) => `${item.order}-${item.title}`}
            renderItem={renderRow}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={[styles.emptyTitle, { color: colors.text }]}>TOC not available</Text>
                <Text style={[styles.emptyBody, { color: colors.textMuted }]}>
                  {emptyMessage || "This book does not have table of contents metadata yet."}
                </Text>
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
    maxHeight: "64%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 10,
    paddingHorizontal: 12,
    overflow: "hidden",
  },
  handle: { width: 42, height: 4, borderRadius: 999, alignSelf: "center", marginBottom: 12, opacity: 0.55 },
  header: { paddingHorizontal: 8, paddingBottom: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 },
  headerCopy: { flex: 1 },
  heading: { fontFamily: serifFont, fontSize: 28, lineHeight: 34, fontWeight: "600" },
  count: { fontSize: 13, marginTop: 4 },
  closeButton: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  listContent: { paddingHorizontal: 0, paddingBottom: 8 },
  rowBorder: { borderRadius: 18, padding: 3, marginBottom: 8 },
  row: { minHeight: 54, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 12 },
  number: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  numberText: { fontSize: 12, fontWeight: "700" },
  copy: { flex: 1, gap: 3 },
  subCopy: { paddingLeft: 16 },
  title: { fontSize: 15, lineHeight: 21, fontWeight: "600" },
  subTitle: { fontSize: 14, fontWeight: "500" },
  subtitle: { fontSize: 12, lineHeight: 17 },
  empty: { alignItems: "center", padding: 24, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: "700" },
  emptyBody: { textAlign: "center", fontSize: 14, lineHeight: 20 },
  pressed: { opacity: 0.78 },
});
