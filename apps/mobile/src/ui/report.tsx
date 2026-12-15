import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { REPORT_DETAILS_MAX, REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason, type ReportTarget } from "@vesto/domain";
import { useReportContent } from "@/lib/api";
import { Sheet, TextField } from "./forms";
import { Button, Chip, InfoBox } from "./kit";
import { color, typography } from "./theme";

/** "Denunciar": o Google Play exige este caminho em tudo o que a IA gera. */
export function ReportContent({ target, targetId, label }: { target: ReportTarget; targetId: string; label: string }) {
  const report = useReportContent();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");

  const close = () => {
    setOpen(false);
    setReason(null);
    setDetails("");
    report.reset();
  };

  return (
    <>
      <Pressable testID={`report-${target}`} accessibilityRole="button" hitSlop={12} onPress={() => setOpen(true)} style={{ alignSelf: "flex-start", paddingVertical: 6 }}>
        <Text style={[typography.bodySm, { color: color.text.secondary, textDecorationLine: "underline" }]}>{label}</Text>
      </Pressable>
      <Sheet visible={open} onClose={close}>
        {report.isSuccess ? (
          <>
            <Text testID="report-sent" style={[typography.headingSm, { color: color.text.primary }]}>Denúncia enviada</Text>
            <Text style={[typography.bodyLg, { color: color.text.secondary }]}>Obrigado. Vamos analisar e usar isso para evitar que aconteça de novo.</Text>
            <Button label="Fechar" testID="report-close" onPress={close} />
          </>
        ) : (
          <>
            <Text style={[typography.headingSm, { color: color.text.primary }]}>O que há de errado?</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {REPORT_REASONS.map((value) => (
                <Chip key={value} testID={`report-reason-${value}`} label={REPORT_REASON_LABELS[value]} selected={reason === value} onPress={() => setReason(value)} />
              ))}
            </View>
            <TextField testID="report-details" label="Conte mais (opcional)" value={details} onChangeText={setDetails} maxLength={REPORT_DETAILS_MAX} multiline />
            {report.isError && <InfoBox tone="error">{report.error.message}</InfoBox>}
            <Button
              testID="report-submit"
              label="Enviar denúncia"
              disabled={!reason}
              loading={report.isPending}
              onPress={() => reason && report.mutate({ target, targetId, reason, details })}
            />
            <Button variant="text" label="Cancelar" onPress={close} disabled={report.isPending} />
          </>
        )}
      </Sheet>
    </>
  );
}
