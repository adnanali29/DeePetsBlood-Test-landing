import pool from '@/lib/db';

export interface GoogleSheetLeadPayload {
  consultationCode: string;
  timestamp?: string;
  name: string;
  phone: string;
  petType: string;
  category: string;
  subTest: string;
  price?: number | string | null;
  city?: string | null;
  pincode?: string | null;
  date?: string | null;
  message?: string | null;
  status?: string;
}

/**
 * Retrieves the Google Sheet Webhook URL from environment variables or admin_settings table.
 */
export async function getGoogleSheetUrl(): Promise<string> {
  const envUrl = process.env.GOOGLE_SHEET_URL || process.env.GOOGLE_SHEET_WEBHOOK_URL;
  if (envUrl && envUrl.trim()) {
    return envUrl.trim();
  }

  try {
    if (pool) {
      const { rows } = await pool.query(
        `SELECT value FROM admin_settings WHERE key = 'google_sheet_url'`
      );
      if (rows.length > 0 && rows[0].value) {
        let val = rows[0].value;
        if (typeof val === 'string') {
          // If stored with extra JSON quotes e.g. "\"https:...\""
          try {
            const parsed = JSON.parse(val);
            if (typeof parsed === 'string') val = parsed;
          } catch {
            // keep val as is
          }
        }
        if (typeof val === 'string' && val.trim()) {
          return val.trim();
        }
      }
    }
  } catch (err) {
    console.error('Error fetching google_sheet_url from database:', err);
  }

  return '';
}

/**
 * Sends a lead payload to the Google Apps Script Webhook via server-side HTTP POST.
 * Server-side requests bypass browser CORS, follow 302 redirects properly, and don't rely on client localStorage.
 */
export async function sendLeadToGoogleSheet(
  lead: GoogleSheetLeadPayload,
  overrideUrl?: string
): Promise<{ success: boolean; message?: string; error?: string; raw?: any }> {
  let targetUrl = (overrideUrl && overrideUrl.trim()) ? overrideUrl.trim() : await getGoogleSheetUrl();

  if (!targetUrl) {
    return {
      success: false,
      error: 'Google Sheet webhook URL is not configured.',
    };
  }

  // Validate URL format
  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    return {
      success: false,
      error: 'Invalid Google Sheet URL format. URL must start with https://',
    };
  }

  const payload = {
    consultationCode: lead.consultationCode || 'DEPE-00',
    timestamp: lead.timestamp || new Date().toISOString(),
    name: lead.name || 'Guest User',
    phone: lead.phone || 'Not Provided',
    petType: lead.petType || 'Dog',
    category: lead.category || 'General Inquiry',
    subTest: lead.subTest || 'Consultation',
    price: lead.price ?? '',
    city: lead.city || '',
    pincode: lead.pincode || '',
    date: lead.date || '',
    message: lead.message || '',
    status: lead.status || 'Active',
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: controller.signal,
    });

    clearTimeout(timeout);

    const textResponse = await response.text();

    // Check if Google returned an authentication/login redirect
    if (
      textResponse.includes('accounts.google.com') ||
      textResponse.includes('ServiceLogin') ||
      textResponse.includes('Sign in - Google Accounts')
    ) {
      return {
        success: false,
        error:
          'Google Apps Script authorization error: The script requires Google Login. In Google Apps Script, click Deploy > Manage deployments > Edit > change "Who has access" to "Anyone" and redeploy.',
      };
    }

    let parsedJson: any = null;
    try {
      parsedJson = JSON.parse(textResponse);
    } catch {
      // Not JSON
    }

    if (!response.ok) {
      return {
        success: false,
        error: `Google Apps Script returned HTTP ${response.status}: ${textResponse.slice(0, 300)}`,
      };
    }

    if (parsedJson && parsedJson.status === 'error') {
      return {
        success: false,
        error: `Google Apps Script error: ${parsedJson.error || 'Unknown script error'}`,
        raw: parsedJson,
      };
    }

    return {
      success: true,
      message: 'Lead sent to Google Sheet successfully.',
      raw: parsedJson || textResponse,
    };
  } catch (err: any) {
    if (err.name === 'AbortError') {
      return {
        success: false,
        error: 'Google Sheet webhook timed out after 15 seconds. Please check your Apps Script deployment.',
      };
    }
    console.error('Error dispatching to Google Sheet:', err);
    return {
      success: false,
      error: err.message || 'Network error communicating with Google Sheet',
    };
  }
}
