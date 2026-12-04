"use client";
/**
 * AlertEditDialog keeps its store-driven open/close contract but delegates the
 * presentation to the shared TradingView-style centered composer, so editing
 * and creation cannot drift apart.
 */
import { useAlertStore } from "@/store/alertStore";
import { AlertFormDialog } from "./CreateAlertDialog";

export function AlertEditDialog() {
  const editingId = useAlertStore((s) => s.editingAlertId);
  const alert = useAlertStore((s) =>
    s.alerts.find((item) => item.id === s.editingAlertId),
  );
  const editAlert = useAlertStore((s) => s.editAlert);

  return (
    <AlertFormDialog
      open={Boolean(editingId && alert)}
      mode="edit"
      alert={alert}
      onClose={() => editAlert(null)}
    />
  );
}
