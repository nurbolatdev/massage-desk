import { useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { Button } from "@/components/Button";
import { DurationChips } from "@/components/DurationChips";
import { ErrorBanner } from "@/components/ErrorBanner";
import { Switch } from "@/components/Switch";
import { TextField } from "@/components/TextField";
import { useCreateService, useUpdateService } from "@/lib/data/hooks";
import {
  FIELD_ORDER,
  HIDDEN_HINT,
  checkDraft,
  createBody,
  draftFrom,
  isEmptyBody,
  serviceSaveErrorKind,
  serviceSaveErrorText,
  updateBody,
  type ServiceDraft,
} from "@/lib/data/serviceForm";
import {
  DURATION_TITLE,
  NAME_LABEL,
  NEW_SERVICE_DURATION,
  OFFERED_LABEL,
  PRICE_SUFFIX,
  PRICE_TITLE,
  SAVE_OFFLINE_TEXT,
  SAVE_SERVICE_LABEL,
  SAVING_LABEL,
  durationChoices,
} from "@/lib/data/serviceScreen";
import type { Service } from "@/lib/data/services";
import { colors, radii, space, typography } from "@/theme";

type Props = { service: Service | null; online: boolean; onDone: () => void };

export function ServiceForm({ service, online, onDone }: Props) {
  const [draft, setDraft] = useState<ServiceDraft>(() => {
    const initial = draftFrom(service);
    return service === null ? { ...initial, duration: String(NEW_SERVICE_DURATION) } : initial;
  });
  const [tried, setTried] = useState(false);
  const [active, setActive] = useState(service?.active ?? true);
  const create = useCreateService();
  const update = useUpdateService();
  const nameRef = useRef<ComponentRef<typeof TextInput>>(null);
  const priceRef = useRef<ComponentRef<typeof TextInput>>(null);
  const submitting = useRef(false);

  const pending = create.isPending || update.isPending;
  const saveError = create.error ?? update.error;
  const problems = tried ? checkDraft(draft).problems : {};

  const clearError = () => {
    if (create.isError) create.reset();
    if (update.isError) update.reset();
  };
  const change = (next: Partial<ServiceDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
    clearError();
  };

  const submit = () => {
    if (pending || submitting.current || !online) return;
    setTried(true);
    const { values, problems: found } = checkDraft(draft);
    if (values === null) {
      const first = FIELD_ORDER.find((field) => field !== "duration" && found[field] !== undefined);
      if (first) (first === "name" ? nameRef : priceRef).current?.focus();
      return;
    }
    const settle = {
      onSuccess: onDone,
      onSettled: () => {
        submitting.current = false;
      },
    };
    if (service === null) {
      submitting.current = true;
      create.mutate(createBody(values), settle);
      return;
    }
    const body = updateBody(service, values, active);
    if (isEmptyBody(body)) {
      onDone();
      return;
    }
    submitting.current = true;
    update.mutate({ id: service.id, body }, settle);
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <TextField
          ref={nameRef}
          label={NAME_LABEL}
          value={draft.name}
          onChangeText={(name) => change({ name })}
          editable={!pending}
          error={problems.name}
        />
        <DurationChips
          title={DURATION_TITLE}
          choices={durationChoices(Number(draft.duration) || null)}
          value={Number(draft.duration) || null}
          onChange={(minutes) => change({ duration: String(minutes) })}
          disabled={pending}
          error={problems.duration}
        />
        <TextField
          ref={priceRef}
          label={PRICE_TITLE}
          suffix={PRICE_SUFFIX}
          keyboardType="numeric"
          value={draft.price}
          onChangeText={(price) => change({ price })}
          editable={!pending}
          error={problems.price}
        />
        {service !== null && (
          <>
            <View style={styles.row}>
              <Text importantForAccessibility="no" accessible={false} style={styles.rowLabel}>
                {OFFERED_LABEL}
              </Text>
              <Switch
                value={active}
                onValueChange={(next) => {
                  setActive(next);
                  clearError();
                }}
                accessibilityLabel={OFFERED_LABEL}
                disabled={pending}
              />
            </View>
            {!active && <Text style={styles.hint}>{HIDDEN_HINT}</Text>}
          </>
        )}
        {saveError ? <ErrorBanner message={serviceSaveErrorText(serviceSaveErrorKind(saveError), saveError)} /> : null}
      </ScrollView>
      <View style={styles.footer}>
        {!online && <Text style={styles.offline}>{SAVE_OFFLINE_TEXT}</Text>}
        <Button label={pending ? SAVING_LABEL : SAVE_SERVICE_LABEL} onPress={submit} disabled={!online || pending} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingTop: space[4], paddingHorizontal: space[16], paddingBottom: space[24], gap: space[12] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[12],
    backgroundColor: colors.surface,
    borderRadius: radii[16],
    paddingVertical: space[12],
    paddingHorizontal: space[14],
  },
  rowLabel: { ...typography.body, fontWeight: "600", color: colors.ink, flex: 1 },
  hint: { ...typography.body, color: colors.muted },
  offline: { ...typography.body, color: colors.muted, marginBottom: space[8] },
  footer: { paddingTop: space[12], paddingHorizontal: space[16], paddingBottom: space[20] },
});
