import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { NAME_MAX_LENGTH, normalizeName } from "@vesto/domain";
import { profileKey, updateName, useProfile } from "@/lib/session";
import { TextField } from "@/ui/forms";
import { Button, InfoBox, Screen } from "@/ui/kit";

// Edição do nome. A saudação do Início usa só o primeiro nome.
export default function EditName() {
  const profile = useProfile();
  const client = useQueryClient();
  const [name, setName] = useState(profile.first_name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!normalizeName(name)) return setError("Digite o seu nome.");
    setBusy(true);
    setError(null);
    try {
      await updateName(name);
      await client.invalidateQueries({ queryKey: profileKey });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
      setBusy(false);
    }
  };

  return (
    <Screen title="Seu nome" leading="back" onLeading={() => router.back()}>
      <TextField
        testID="name-input"
        label="Nome"
        value={name}
        onChangeText={(text) => {
          setError(null);
          setName(text);
        }}
        placeholder="Como podemos te chamar?"
        autoCapitalize="words"
        autoComplete="given-name"
        textContentType="givenName"
        maxLength={NAME_MAX_LENGTH}
        onSubmitEditing={save}
      />
      {error && <InfoBox tone="error">{error}</InfoBox>}
      <Button testID="name-save" label="Salvar" onPress={save} loading={busy} />
    </Screen>
  );
}
