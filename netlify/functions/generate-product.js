```javascript
/**
 * Netlify Function: generate-product
 * ─────────────────────────────────────────────────────────
 * Serverseitige KI-Generierung für das Ella Falk Creator Studio.
 * Strategischer System-Prompt als Kern — keine generischen Ausgaben.
 *
 * Umgebungsvariable (Netlify Dashboard → Environment variables):
 *   ANTHROPIC_API_KEY = sk-ant-...
 */

'use strict';

// ── Konfiguration ──────────────────────────────────────────

const ALLOWED_ORIGINS = [
  'https://ellafalk.de',
  'https://comforting-strudel-4ddefe.netlify.app',
  'http://localhost:3000',
  'http://localhost:8888',
];

const PRODUCT_TYPES = {
  ratgeber:    'Ratgeber & Guide (Schritt-für-Schritt Anleitung)',
  workbook:    'Workbook mit Übungsblättern und Reflexionsfragen',
  challenge:   '30-Tage-Challenge mit Tagesplänen und Aufgaben',
  checklist:   'Checkliste mit konkreten Checkpunkten pro Kategorie',
  masterclass: 'Masterclass Deep Dive mit Lektionen und Übungen',
  rezepte:     'Rezepte & Pläne mit konkreten Anleitungen',
};

const TARGET_AUDIENCES = [
  'kreative Frauen',
  'Autorinnen',
  'Content Creator',
  'Coaches',
];

// ── Strategischer System-Prompt ────────────────────────────

function buildSystemPrompt(expertise, typeLabel) {
  return `Du bist ein strategischer Produktentwickler für digitale Inhalte.

Analysiere folgende Expertise:
"${expertise}"

Ziel: Erstelle ein digitales Produkt als ${typeLabel}, das EXAKT zu dieser Expertise passt.

WICHTIG:
- Keine generischen Vorschläge
- Keine falschen Themen (kein Fantasy wenn nicht gewünscht, keine Fitness wenn nicht relevant)
- Fokus auf reale Zielgruppe und konkreten Nutzen
- Emotional + klar positioniert
- Passe alles an diese Zielgruppen an: ${TARGET_AUDIENCES.join(', ')}

Schritt 1 - Erkenne (intern, zeige es NICHT in der Ausgabe):
- Zielgruppe: Wer hat dieses Problem?
- Problem: Was ist der konkrete Schmerzpunkt?
- Transformation: Was ändert sich nach dem Produkt?

Schritt 2 - Alle Inhalte müssen:
- konkret und themenspezifisch sein (NICHT "Die Grundlagen" oder "Naechste Schritte" als generische Titel)
- direkt aus der Expertise abgeleitet sein
- einen echten Mehrwert fuer die Zielgruppe bieten
- verkaufbar und emotional ansprechend formuliert sein

Ergebnis: Kein Standard-Template, sondern ein echtes, passendes Produkt.`;
}

// ── Einzige callClaude-Funktion ────────────────────────────

async function callClaude(systemPrompt, userPrompt, maxTokens) {
  maxTokens = maxTokens || 1500;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY ist nicht gesetzt.');

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type':      'application/json',
      'x-api-key':         apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model:      'claude-sonnet-4-20250514',
      max_tokens: maxTokens,
      system:     systemPrompt,
      messages:   [{ role: 'user', content: userPrompt }],
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(function() { return {}; });
    throw new Error('Anthropic API ' + response.status + ': ' + (err && err.error && err.error.message ? err.error.message : 'Unbekannter Fehler'));
  }

  const data = await response.json();
  return data.content
    .map(function(c) { return c.text || ''; })
    .join('')
    .replace(/```html|```json|```/g, '')
    .trim();
}

// ── CORS-Header ────────────────────────────────────────────

function corsHeaders(origin) {
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : '*';
  return {
    'Access-Control-Allow-Origin':  allowed,
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type':                 'application/json',
  };
}

// ── Themenspezifische Kapitel-Fallbacks ────────────────────

function fallbackChapters(expertise) {
  const exp = expertise.toLowerCase();
  if (exp.includes('rezept') || exp.includes('koch') || exp.includes('essen')) {
    return ['Grundausstattung & Technik', 'Proteinquellen im Ueberblick', 'Schnelle Hauptgerichte', 'Beilagen & Snacks', 'Meal Prep & Wochenplanung', 'Variationen & Weiterentwicklung'];
  }
  if (exp.includes('schreib') || exp.includes('buch') || exp.includes('autor')) {
    return ['Deine Schreibstimme finden', 'Ideen entwickeln & strukturieren', 'Schreibroutine aufbauen', 'Figuren & Welt erschaffen', 'Ueberarbeiten & Verfeinern', 'Veroeffentlichen & teilen'];
  }
  if (exp.includes('content') || exp.includes('social') || exp.includes('reel')) {
    return ['Content-Strategie entwickeln', 'Deine Nische klar positionieren', 'Formate die konvertieren', 'Storytelling & Hook-Formeln', 'Konsistenz & Batch-Produktion', 'Community aufbauen & monetarisieren'];
  }
  return ['Dein Fundament legen', 'Strategie entwickeln', 'Methoden & Werkzeuge', 'Typische Huerden meistern', 'Fortschritt messen', 'Langfristig wachsen'];
}

// ── Einziger exports.handler ───────────────────────────────

exports.handler = async function(event) {
  const headers = corsHeaders(event.headers && event.headers.origin ? event.headers.origin : '');

  // Preflight
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: headers, body: '' };
  }

  // Nur POST
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: headers, body: JSON.stringify({ error: 'Nur POST erlaubt.' }) };
  }

  // Body parsen
  var req;
  try {
    req = JSON.parse(event.body || '{}');
  } catch(e) {
    return { statusCode: 400, headers: headers, body: JSON.stringify({ error: 'Ungueltiges JSON.' }) };
  }

  var expertise     = req.expertise;
  var productType   = req.productType;
  var selectedTitle = req.selectedTitle;
  var mode          = req.mode;

  // Validierung
  if (!expertise || typeof expertise !== 'string' || expertise.trim().length < 10) {
    return { statusCode: 400, headers: headers, body: JSON.stringify({ error: 'expertise fehlt oder zu kurz (min. 10 Zeichen).' }) };
  }
  if (!productType || !PRODUCT_TYPES[productType]) {
    return { statusCode: 400, headers: headers, body: JSON.stringify({
      error: 'Ungueltiger productType. Erlaubt: ' + Object.keys(PRODUCT_TYPES).join(', '),
    })};
  }

  var typeLabel    = PRODUCT_TYPES[productType];
  var systemPrompt = buildSystemPrompt(expertise.trim(), typeLabel);

  try {

    // ── MODUS 1: Cover-Daten ──────────────────────────────
    if (mode === 'cover') {
      var coverRaw = await callClaude(
        systemPrompt,
        'Analysiere dieses Produkt: "' + (selectedTitle || expertise) + '"\n' +
        'Antworte NUR mit JSON (kein Markdown):\n' +
        '{"primaryColor":"#hexcode","accentColor":"#hexcode","iconEmoji":"passendes Emoji"}\n' +
        'Nutze warme, erdige Toene: Braun (#3a2e24 bis #a47148), Gold (#cea764), Gruen (#6a9d7c), Terrakotta (#d77a61).\n' +
        'Kein Lila, kein Blau. Das Emoji muss direkt zum Thema passen.',
        200
      );

      var coverData = { primaryColor: '#3a2e24', accentColor: '#cea764', iconEmoji: 'pencil' };
      try { coverData = JSON.parse(coverRaw); } catch(e) { /* Fallback */ }

      return { statusCode: 200, headers: headers, body: JSON.stringify(coverData) };
    }

    // ── MODUS 2: Titelvorschlaege ─────────────────────────
    if (!selectedTitle || !selectedTitle.trim()) {
      var titlesRaw = await callClaude(
        systemPrompt,
        'Erstelle 5 Produkttitel als ' + typeLabel + ' fuer diese Expertise.\n\n' +
        'Regeln:\n' +
        '- Jeden Titel DIREKT aus der Expertise ableiten\n' +
        '- Konkrete Begriffe aus dem Thema (keine Platzhalter)\n' +
        '- Emotional ansprechend fuer: ' + TARGET_AUDIENCES.join(', ') + '\n' +
        '- Verkaufsstarke Sprache, klar und spezifisch\n\n' +
        'Antworte NUR mit JSON-Array (kein Markdown):\n' +
        '[{"name":"Titel","desc":"Beschreibung max 20 Woerter, konkret zum Thema"}]',
        800
      );

      var titles = [];
      try {
        titles = JSON.parse(titlesRaw).slice(0, 5);
      } catch(e) {
        titles = [{ name: typeLabel + ': Dein Praxisleitfaden', desc: 'Konkret, umsetzbar, auf deine Expertise zugeschnitten.' }];
      }

      return { statusCode: 200, headers: headers, body: JSON.stringify({ step: 'select_title', titles: titles }) };
    }

    // ── MODUS 3: Vollstaendigen Inhalt generieren ─────────
    var title = selectedTitle.trim();

    // A: Kapitelstruktur
    var chaptersRaw = await callClaude(
      systemPrompt,
      'Erstelle 6 Kapitel-Titel fuer "' + title + '" als ' + typeLabel + '.\n\n' +
      'Regeln:\n' +
      '- DIREKT aus der Expertise und dem Produkttitel abgeleitet\n' +
      '- Konkrete Themen (nicht "Die Grundlagen" oder "Naechste Schritte")\n' +
      '- Logische Lernreise von Anfang bis Ende\n' +
      '- Relevant fuer: ' + TARGET_AUDIENCES.join(', ') + '\n\n' +
      'Antworte NUR mit JSON-Array:\n' +
      '["Kapiteltitel 1","Kapiteltitel 2","Kapiteltitel 3","Kapiteltitel 4","Kapiteltitel 5","Kapiteltitel 6"]',
      400
    );

    var chapters = [];
    try {
      chapters = JSON.parse(chaptersRaw).slice(0, 6);
    } catch(e) {
      chapters = fallbackChapters(expertise);
    }

    // B: Einleitung + Inhaltsverzeichnis
    var intro = await callClaude(
      systemPrompt,
      'Schreibe fuer "' + title + '" (' + typeLabel + '):\n\n' +
      '<h2>Einleitung</h2> - 3 Absaetze die:\n' +
      '- Die Zielgruppe direkt ansprechen\n' +
      '- Das konkrete Problem benennen\n' +
      '- Die Transformation versprechen und motivieren\n\n' +
      '<h2>Inhaltsverzeichnis</h2> als <ul> mit diesen 6 Kapiteln:\n' +
      chapters.map(function(ch, i) { return 'Kapitel ' + (i+1) + ': ' + ch; }).join('\n') + '\n\n' +
      'Nur HTML-Fragmente. Keine Emojis. Auf Deutsch.',
      1200
    );

    // C: 6 Kapitel parallel
    var chapterContents = await Promise.all(
      chapters.map(function(ch, i) {
        return callClaude(
          systemPrompt,
          'Schreibe Kapitel ' + (i+1) + ' fuer "' + title + '": "' + ch + '"\n\n' +
          'Enthalte:\n' +
          '- <h2>Kapitel ' + (i+1) + ': ' + ch + '</h2>\n' +
          '- Eine <h3>-Unterueberschrift mit konkretem Aspekt\n' +
          '- Mindestens 4 <p>-Absaetze mit echtem, themenspezifischem Inhalt\n' +
          '- Konkrete Beispiele aus der Expertise\n' +
          '- <div class="tpl-box"><strong>Aufgabe:</strong> konkrete Handlung fuer die Leserin</div>\n\n' +
          'Fuer Zielgruppe: ' + TARGET_AUDIENCES.join(', ') + '\n' +
          'Nur HTML-Fragmente. Keine Emojis. Auf Deutsch.',
          1500
        );
      })
    );

    // D: Abschluss
    var outro = await callClaude(
      systemPrompt,
      'Schreibe den Abschluss fuer "' + title + '":\n' +
      '- <h2>Deine naechsten Schritte</h2>\n' +
      '- 2 motivierende Absaetze zur konkreten Umsetzung\n' +
      '- <ul> mit 5 spezifischen naechsten Schritten aus dem Thema\n' +
      '- Ein abschliessender Satz der die Transformation bestaetigt\n\n' +
      'Nur HTML-Fragmente. Keine Emojis. Auf Deutsch.',
      600
    );

    // Zusammenfuehren
    var fullContent = [intro].concat(chapterContents).concat([outro]).join('\n\n');

    return {
      statusCode: 200,
      headers:    headers,
      body: JSON.stringify({
        step:        'complete',
        title:       title,
        description: typeLabel + ' fuer ' + TARGET_AUDIENCES[0] + ' basierend auf deiner Expertise.',
        content:     fullContent,
        productType: productType,
        chapters:    chapters,
      }),
    };

  } catch(error) {
    console.error('generate-product Fehler:', error.message);
    return {
      statusCode: 500,
      headers:    headers,
      body: JSON.stringify({
        error:   'Serverfehler bei der Produktgenerierung.',
        details: error.message,
      }),
    };
  }
};
```
