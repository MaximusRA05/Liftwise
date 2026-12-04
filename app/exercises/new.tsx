import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDb } from "../../src/db/DbProvider";
import { EQUIPMENT, EXERCISE_TYPES, MUSCLES, createExercise } from "../../src/db/repos/exercises";
import type { ExerciseType } from "../../src/domain/types";
import { useTheme } from "../../src/theme/ThemeProvider";
import { Backdrop } from "../../src/ui/Backdrop";
import { ChromeText } from "../../src/ui/ChromeText";
import { FilterChip } from "../../src/ui/FilterChip";
import { Glass } from "../../src/ui/Glass";
import { GlossButton } from "../../src/ui/GlossButton";
import { goBack } from '../../src/navigation/goBack';

export default function NewExerciseScreen() {
   const db = useDb();
   const insets = useSafeAreaInsets();
   const { color, font } = useTheme();

   const [name, setName] = useState("");
   const [type, setType] = useState<ExerciseType>("weight_reps");
   const [equipment, setEquipment] = useState<string | null>(null);
   const [muscle, setMuscle] = useState<string | null>(null);
   const [error, setError] = useState<string | null>(null);

   const save = () => {
      if (!name.trim()) {
         setError("Give the exercise a name.");
         return;
      }
      if (!equipment || !muscle) {
         setError("Choose equipment and a muscle.");
         return;
      }
      try {
         createExercise(db, { name, type, equipment, muscle, restSec: null });
      } catch (e) {
         setError(e instanceof Error ? e.message : "Could not save.");
         return;
      }
      goBack();
   };

   const label = (text: string) => (
      <Text style={[styles.label, { fontFamily: font.mono, color: color.textDim }]}>{text.toUpperCase()}</Text>
   );

   return (
      <Backdrop>
         <ScrollView
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }]}
         >
            <View style={styles.header}>
               <GlossButton label="Back" variant="ghost" onPress={() => goBack()} testID="new-exercise-back" />
            </View>
            <ChromeText size={36}>New exercise</ChromeText>

            {label("Name")}
            <Glass>
               <TextInput
                  testID="new-exercise-name"
                  value={name}
                  onChangeText={setName}
                  placeholder="Exercise name"
                  placeholderTextColor={color.textDim}
                  style={[styles.input, { fontFamily: font.ui, color: color.text }]}
               />
            </Glass>

            {label("Type")}
            <View style={styles.chips}>
               {EXERCISE_TYPES.map((t) => (
                  <FilterChip
                     key={t.value}
                     label={t.label}
                     testID={`type-chip-${t.value}`}
                     selected={type === t.value}
                     onPress={() => setType(t.value)}
                  />
               ))}
            </View>

            {label("Equipment")}
            <View style={styles.chips}>
               {EQUIPMENT.map((e) => (
                  <FilterChip
                     key={e}
                     label={e}
                     testID={`equipment-chip-${e}`}
                     selected={equipment === e}
                     onPress={() => setEquipment(e)}
                  />
               ))}
            </View>

            {label("Muscle")}
            <View style={styles.chips}>
               {MUSCLES.map((m) => (
                  <FilterChip
                     key={m}
                     label={m}
                     testID={`muscle-chip-${m}`}
                     selected={muscle === m}
                     onPress={() => setMuscle(m)}
                  />
               ))}
            </View>

            {error ? <Text style={[styles.error, { fontFamily: font.ui, color: color.text }]}>{error}</Text> : null}

            <View style={styles.save}>
               <GlossButton label="Save" onPress={save} testID="new-exercise-save" />
            </View>
         </ScrollView>
      </Backdrop>
   );
}

const styles = StyleSheet.create({
   content: { paddingHorizontal: 16 },
   header: { flexDirection: "row", alignItems: "center", marginBottom: 8 },
   label: { marginTop: 24, marginBottom: 8, fontSize: 11, letterSpacing: 0.5 },
   input: { paddingHorizontal: 12, paddingVertical: 12, fontSize: 16 },
   chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
   error: { marginTop: 16, fontSize: 14 },
   save: { marginTop: 24 },
});
