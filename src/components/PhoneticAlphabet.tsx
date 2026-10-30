import { useState } from "react";
import { Field } from "../ui";

/** Alfabeto de deletreo de radiotelefonía (OACI, Anexo 10 vol. II). La pronunciación va a la
 *  española, con la sílaba tónica en mayúsculas (como la marca la OACI). */
export const ALPHABET: [string, string, string][] = [
  ["A", "Alfa", "AL-fa"],
  ["B", "Bravo", "BRA-vo"],
  ["C", "Charlie", "CHAR-li"],
  ["D", "Delta", "DEL-ta"],
  ["E", "Echo", "E-co"],
  ["F", "Foxtrot", "FOX-trot"],
  ["G", "Golf", "golf"],
  ["H", "Hotel", "jo-TEL"],
  ["I", "India", "IN-dia"],
  ["J", "Juliett", "YU-li-et"],
  ["K", "Kilo", "KI-lo"],
  ["L", "Lima", "LI-ma"],
  ["M", "Mike", "maik"],
  ["N", "November", "no-VEM-ber"],
  ["O", "Oscar", "OS-car"],
  ["P", "Papa", "pa-PA"],
  ["Q", "Quebec", "ke-BEC"],
  ["R", "Romeo", "RO-mi-o"],
  ["S", "Sierra", "si-E-rra"],
  ["T", "Tango", "TAN-go"],
  ["U", "Uniform", "YU-ni-form"],
  ["V", "Victor", "VIC-tor"],
  ["W", "Whiskey", "UIS-ki"],
  ["X", "X-ray", "EX-rei"],
  ["Y", "Yankee", "YAN-ki"],
  ["Z", "Zulu", "ZU-lu"],
];

/** Cifras en inglés tal como las pide la OACI (en español se dicen normal: uno, dos, tres…). */
export const DIGITS: [string, string, string][] = [
  ["0", "Zero", "ZI-ro"],
  ["1", "One", "uan"],
  ["2", "Two", "tu"],
  ["3", "Three", "tri"],
  ["4", "Four", "FO-ar"],
  ["5", "Five", "faif"],
  ["6", "Six", "six"],
  ["7", "Seven", "SE-ven"],
  ["8", "Eight", "eit"],
  ["9", "Nine", "NAI-ner"],
];
const EXTRA: [string, string, string][] = [
  [",", "Decimal", "DE-si-mal"],
  ["00", "Hundred", "JAN-dred"],
  ["000", "Thousand", "TAU-sand"],
];

const WORD = Object.fromEntries([...ALPHABET, ...DIGITS].map(([k, w]) => [k, w]));

/** «EC-XYZ» → «Echo Charlie – X-ray Yankee Zulu». Guiones y espacios separan grupos; lo demás se ignora. */
export function spell(text: string): string {
  return text
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[-\s/]+/)
    .map((g) => [...g].map((c) => WORD[c]).filter(Boolean).join(" "))
    .filter(Boolean)
    .join(" – ");
}

export function PhoneticAlphabet() {
  const [text, setText] = useState("");
  const out = spell(text);
  return (
    <div className="phonetic">
      <Field label="Deletrear" hint="Una matrícula, un indicativo o lo que tengas que decir por radio.">
        {(id) => (
          <input id={id} value={text} onChange={(e) => setText(e.target.value)} placeholder="EC-XYZ"
            autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={40} />
        )}
      </Field>
      {out && <p className="phonetic__out" aria-live="polite">{out}</p>}

      <div className="table-wrap">
        <table className="table phonetic__table">
          <caption className="sr-only">Alfabeto aeronáutico OACI</caption>
          <thead>
            <tr><th scope="col">Letra</th><th scope="col">Palabra</th><th scope="col">Se dice</th></tr>
          </thead>
          <tbody>
            {ALPHABET.map(([l, w, p]) => (
              <tr key={l}><th scope="row" className="mono">{l}</th><td>{w}</td><td className="muted">{p}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="phonetic__sub">Números en inglés</h3>
      <p className="muted small">En español se dicen normal (uno, dos, tres…), cifra a cifra: QNH «uno cero uno tres».</p>
      <div className="table-wrap">
        <table className="table phonetic__table">
          <caption className="sr-only">Cifras en inglés según la OACI</caption>
          <thead>
            <tr><th scope="col">Cifra</th><th scope="col">Palabra</th><th scope="col">Se dice</th></tr>
          </thead>
          <tbody>
            {[...DIGITS, ...EXTRA].map(([d, w, p]) => (
              <tr key={d}><th scope="row" className="mono">{d}</th><td>{w}</td><td className="muted">{p}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
