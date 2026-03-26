/**
 * Netlify Function: generate-product
 * ------------------------------------
 * Empfängt eine Produktanfrage vom Frontend,
 * ruft die Anthropic Claude API auf und gibt
 * title, description und content zurück.
 *
 * Umgebungsvariable erforderlich (in Netlify Dashboard setzen):
 *   ANTHROPIC_API_KEY = sk-ant-...
 */

// Erlaubte CORS-Origins (anpassen falls nötig)
const ALLOWED_ORIGINS = [
  'https://ellafalk.de',
  'https://comforting-strudel-4ddefe.netlify.app',
  'http://localhost:3000', // für lokale Entwicklung
];

// Produkttypen mit ihren Prompts
const PRODUCT_TYPES = {
  ratgeber:    'Ratgeber & Guide (Schritt-für-Schritt Anleitung)',
  workbook:    'Workbook mit Übungsblättern und Reflexionsfragen',
  challenge:   '30-Tage-Challenge mit Tagesplänen und Aufgaben',
  checklist:   'Checkliste mit konkreten Checkpunkten pro Kategorie',
  masterclass: 'Masterclass Deep Dive mit Lektionen und Übungen',
  rezepte:     'Rezepte & Pläne mit konkreten Anleitungen',
};

/**
 * Einen einzelnen Anthropic API-Call ausführen
 */
async function callClaude(prompt, maxTokens = 1500) {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY ist nicht gesetzt.');
  }

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(`Anthropic API Fehler ${response.status}: ${error?.error?.message || 'Unbekannter Fehler'}`);
  }

  const data = await response.json();
  return data.content.map(c => c.text || '').join('').replace(/```html|```json|```/g, '').trim();
}

/**
 * CORS-Header für die Response
 */
function corsHeaders(origin) {
  const allowedOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
}

/**
 * Haupt-Handler der Netlify Function
 */
exports.handler = async (event, context) => {
  const origin = event.headers?.origin || '';
  const headers = corsHeaders(origin);

  // Preflight OPTIONS-Request (CORS)
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  // Nur POST erlaubt
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: 'Methode nicht erlaubt. Nur POST.' }),
    };
  }

  // Request-Body parsen
  let requestData;
  try {
    requestData = JSON.parse(event.body || '{}');
  } catch {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'Ungültiges JSON im Request-Body.' }),
    };
  }

  // Pflichtfelder prüfen
  const { expertise, productType, selectedTitle } = requestData;

  if (!expertise || typeof expertise !== 'string' || expertise.trim().length < 10) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'expertise fehlt oder ist zu kurz (min. 10 Zeichen).' }),
    };
  }

  if (!productType || !PRODUCT_TYPES[productType]) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({
        error: `Ungültiger productType. Erlaubt: ${Object.keys(PRODUCT_TYPES).join(', ')}`,
      }),
    };
  }

  const typeLabel = PRODUCT_TYPES[productType];

  try {
    // ── Schritt 1: Titel generieren (falls kein Titel angegeben) ──
    let title = selectedTitle?.trim() || null;
    let description = '';

    if (!title) {
      const titlesRaw = await callClaude(
        `Erstelle 4 verkaufsstarke Produkttitel für ein "${typeLabel}" basierend auf: "${expertise}".
Antworte NUR mit JSON-Array: [{"name":"Titel","desc":"Beschreibung max 20 Wörter"}]`,
        600
      );

      let titles = [];
      try {
        titles = JSON.parse(titlesRaw);
      } catch {
        titles = [{ name: `${typeLabel} Guide`, desc: 'Dein persönlicher Leitfaden.' }];
      }

      title = titles[0]?.name || `${typeLabel} Guide`;
      description = titles[0]?.desc || '';

      // Alle Titel zurückgeben für die Auswahl im Frontend
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          step: 'select_title',
          titles,
        }),
      };
    }

    // ── Schritt 2: Vollständigen Inhalt generieren ──
    const basePrompt = `Du schreibst ein digitales Produkt (${typeLabel}) mit dem Titel "${title}".
Expertise des Erstellers: "${expertise}".
Antworte NUR mit HTML-Fragmenten (kein DOCTYPE, kein html/head/body).
Nutze: <h2>, <h3>, <p>, <ul>, <li>, <div class="tpl-box"><strong>Label:</strong> Inhalt</div>
Auf Deutsch. Keine Emojis. Vollständige Sätze, echter Inhalt.`;

    // Kapiteltitel holen
    const chaptersRaw = await callClaude(
      `Gib NUR ein JSON-Array mit 6 Kapiteltiteln für "${title}" (${typeLabel}) passend zu: "${expertise}".
Format: ["Titel1","Titel2","Titel3","Titel4","Titel5","Titel6"]`,
      300
    );

    let chapters = [];
    try {
      chapters = JSON.parse(chaptersRaw);
    } catch {
      chapters = [
        'Die Grundlagen', 'Dein Fahrplan', 'Methoden & Tools',
        'Fehler vermeiden', 'Fortschritt messen', 'Nächste Schritte',
      ];
    }

    // Einleitung + Inhaltsverzeichnis
    const intro = await callClaude(
      `${basePrompt}\n\nSchreibe: Einleitung (h2, 3 Absätze) und Inhaltsverzeichnis (h2, ul mit diesen 6 Kapiteln: ${chapters.join(', ')}).`,
      1200
    );

    // Kapitel 1-6 parallel generieren (schneller)
    const chapterPromises = chapters.map((ch, i) =>
      callClaude(
        `${basePrompt}\n\nSchreibe Kapitel ${i + 1}: "${ch}".
Enthalte: <h2>Kapitel ${i + 1}: ${ch}</h2>, eine <h3>-Unterüberschrift, mindestens 4 <p>-Absätze mit echtem Inhalt, eine <div class="tpl-box">.`,
        1500
      )
    );

    const chapterContents = await Promise.all(chapterPromises);

    // Abschluss
    const outro = await callClaude(
      `${basePrompt}\n\nSchreibe den Abschluss: <h2>Deine nächsten Schritte</h2>, 2 Absätze, Checkliste mit 5 Punkten.`,
      600
    );

    // Alles zusammenführen
    const fullContent = [intro, ...chapterContents, outro].join('\n\n');

    // Erfolgreiche Antwort
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        step: 'complete',
        title,
        description: description || `${typeLabel} basierend auf deiner Expertise.`,
        content: fullContent,
        productType,
        chapters,
      }),
    };

  } catch (error) {
    console.error('generate-product Fehler:', error.message);

    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: 'Interner Serverfehler bei der Produktgenerierung.',
        details: error.message,
      }),
    };
  }
};
