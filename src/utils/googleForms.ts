export interface ContactFormConfig {
  formId: string;
  embedUrl: string;
  updatedByUid: string;
  updatedAt?: string;
}

const CONTACT_FORM_STORAGE_KEY = 'saiku_contact_form_v1';

export const DEFAULT_CONTACT_FORM: ContactFormConfig = {
  formId: '1FAIpQLSfxl_J_2cyFB-lO8aAfhmFLfLbN9_Eadq7LfavZTBPGH98Ogw',
  embedUrl:
    'https://docs.google.com/forms/d/e/1FAIpQLSfxl_J_2cyFB-lO8aAfhmFLfLbN9_Eadq7LfavZTBPGH98Ogw/viewform?embedded=true',
  updatedByUid: '',
};

const GOOGLE_FORM_URL_RE =
  /^https:\/\/docs\.google\.com\/forms\/d\/(e\/)?([a-zA-Z0-9_-]{6,120})(?:\/(?:viewform|edit))?(?:[?#].*)?$/;

const FORM_EMBED_STRICT_RE =
  /^https:\/\/docs\.google\.com\/forms\/d\/(?:e\/)?[a-zA-Z0-9_-]{6,120}\/viewform\?embedded=true$/;

export function parseGoogleFormEmbedUrl(
  raw: string
): { formId: string; embedUrl: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = GOOGLE_FORM_URL_RE.exec(trimmed);
  if (!match) return null;
  const isPublishedE = Boolean(match[1]);
  const formId = match[2];
  const embedUrl = isPublishedE
    ? `https://docs.google.com/forms/d/e/${formId}/viewform?embedded=true`
    : `https://docs.google.com/forms/d/${formId}/viewform?embedded=true`;
  if (!FORM_EMBED_STRICT_RE.test(embedUrl)) return null;
  return { formId, embedUrl };
}

export function isValidGoogleFormEmbedUrl(url: string): boolean {
  return FORM_EMBED_STRICT_RE.test(url);
}

export function buildContactFormBatchUpdateRequests(
  lang: 'es' | 'en',
  useFallbackScale = false
): { requests: Record<string, unknown>[] } {
  const isEs = lang === 'es';
  const ratingQuestion = useFallbackScale
    ? {
        required: true,
        scaleQuestion: {
          low: 1,
          high: 5,
          lowLabel: isEs ? '1 estrella' : '1 star',
          highLabel: isEs ? '5 estrellas' : '5 stars',
        },
      }
    : {
        required: true,
        ratingQuestion: {
          ratingScaleLevel: 5,
          iconType: 'STAR',
        },
      };

  return {
    requests: [
      {
        updateFormInfo: {
          info: {
            description: isEs
              ? '¿Has encontrado un error o tienes comentarios sobre Saikumathon (en fase beta)? Rellena este formulario y nos pondremos en contacto contigo si es necesario.'
              : 'Found a bug or have feedback about Saikumathon (in beta)? Fill out this form and we will reach out if needed.',
          },
          updateMask: 'description',
        },
      },
      {
        createItem: {
          item: {
            title: isEs ? 'Nombre y apellidos' : 'Full name',
            questionItem: {
              question: {
                required: true,
                textQuestion: { paragraph: false },
              },
            },
          },
          location: { index: 0 },
        },
      },
      {
        createItem: {
          item: {
            title: isEs
              ? 'Correo electrónico (por si tuviéramos que contactar)'
              : 'Email address (in case we need to reach out)',
            questionItem: {
              question: {
                required: true,
                textQuestion: { paragraph: false },
              },
            },
          },
          location: { index: 1 },
        },
      },
      {
        createItem: {
          item: {
            title: isEs
              ? 'Detalla los problemas, errores o comentarios'
              : 'Describe the issue, bug, or feedback',
            questionItem: {
              question: {
                required: true,
                textQuestion: { paragraph: true },
              },
            },
          },
          location: { index: 2 },
        },
      },
      {
        createItem: {
          item: {
            title: isEs ? 'Valoración de Saikumathon (5 estrellas)' : 'Rate Saikumathon (5 stars)',
            questionItem: {
              question: ratingQuestion,
            },
          },
          location: { index: 3 },
        },
      },
    ],
  };
}

export async function createGoogleContactForm(
  accessToken: string,
  lang: 'es' | 'en'
): Promise<{ formId: string; embedUrl: string }> {
  const title =
    lang === 'es'
      ? 'Saikumathon — Contacto y comentarios'
      : 'Saikumathon — Contact & Feedback';

  const createRes = await fetch('https://forms.googleapis.com/v1/forms', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      info: {
        title,
        documentTitle: title,
      },
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    const err = new Error(errText || `Google Forms create failed (${createRes.status})`);
    (err as Error & { status?: number }).status = createRes.status;
    throw err;
  }

  const created = (await createRes.json()) as {
    formId?: string;
    responderUri?: string;
  };
  const formId = created.formId?.trim();
  if (!formId) {
    throw new Error('Google Forms API did not return a formId.');
  }
  const safeFormId = encodeURIComponent(formId);

  let updateRes = await fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildContactFormBatchUpdateRequests(lang, false)),
  });

  // Fallback to 1–5 scale question if ratingQuestion isn't supported in the user's API response
  if (!updateRes.ok && updateRes.status === 400) {
    updateRes = await fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildContactFormBatchUpdateRequests(lang, true)),
    });
  }

  if (!updateRes.ok) {
    const errText = await updateRes.text().catch(() => '');
    const err = new Error(errText || `Google Forms update failed (${updateRes.status})`);
    (err as Error & { status?: number }).status = updateRes.status;
    throw err;
  }

  // Ensure the form is published and accepting responses for embedded visitors (best-effort)
  await fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}:setPublishSettings`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      publishSettings: {
        publishState: {
          isPublished: true,
          isAcceptingResponses: true,
        },
      },
    }),
  }).catch(() => undefined);

  const normalized =
    (created.responderUri ? parseGoogleFormEmbedUrl(created.responderUri) : null) ||
    parseGoogleFormEmbedUrl(`https://docs.google.com/forms/d/${formId}/viewform`);

  if (!normalized) {
    return {
      formId,
      embedUrl: `https://docs.google.com/forms/d/${safeFormId}/viewform?embedded=true`,
    };
  }
  return normalized;
}

export function loadLocalContactForm(): ContactFormConfig | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(CONTACT_FORM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ContactFormConfig>;
    if (
      typeof parsed.formId === 'string' &&
      typeof parsed.embedUrl === 'string' &&
      isValidGoogleFormEmbedUrl(parsed.embedUrl)
    ) {
      return {
        formId: parsed.formId,
        embedUrl: parsed.embedUrl,
        updatedByUid: typeof parsed.updatedByUid === 'string' ? parsed.updatedByUid : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveLocalContactForm(config: ContactFormConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(CONTACT_FORM_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}
