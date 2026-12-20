import { NextResponse } from 'next/server';
import { Resend } from 'resend';

// Only instantiate Resend if the API key is available
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

// what a visitor typed goes into the mail as text, never as markup
const escape = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

// the postcard's drawn signature, a small PNG, comes along as an attachment
const SIGN = 'data:image/png;base64,';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { name, email, company, message, signature, stamp } = body;

    // 1. Validate required fields
    if (!name || !email || !message) {
      return NextResponse.json(
        { error: 'Name, email, and message are required fields.' },
        { status: 400 }
      );
    }

    // 2. Check if Resend is configured
    if (!resend) {
      console.error('RESEND_API_KEY is not defined in environment variables.');
      return NextResponse.json(
        { error: 'Email service is not configured. Please try again later.' },
        { status: 500 }
      );
    }

    const signed = typeof signature === 'string' && signature.startsWith(SIGN) && signature.length < 400_000;

    // 3. Send the email
    const { data, error } = await resend.emails.send({
      from: 'Portfolio Contact <onboarding@resend.dev>', // standard resend testing email
      to: ['ayushraj4820@gmail.com'],
      subject: 'New Portfolio Contact Message',
      replyTo: email,
      html: `
        <h2>New Contact Form Submission</h2>
        <p><strong>Name:</strong> ${escape(name)}</p>
        <p><strong>Email:</strong> ${escape(email)}</p>
        <p><strong>Company:</strong> ${escape(company) || 'Not provided'}</p>
        ${stamp ? `<p><strong>Stamp:</strong> ${escape(stamp)}</p>` : ''}
        <p><strong>Timestamp:</strong> ${new Date().toISOString()}</p>
        <br/>
        <p><strong>Message:</strong></p>
        <p>${escape(message).replace(/\n/g, '<br/>')}</p>
        ${signed ? '<p><em>Signed (signature.png attached)</em></p>' : ''}
      `,
      attachments: signed ? [{ filename: 'signature.png', content: Buffer.from(signature.slice(SIGN.length), 'base64') }] : undefined,
    });

    if (error) {
       console.error('Resend API Error:', error);
      return NextResponse.json(
        { error: 'Failed to send email. Please try again later.' },
        { status: 500 }
      );
    }

    // 4. Return success
    return NextResponse.json({ success: true, data }, { status: 200 });

  } catch (err: unknown) {
    console.error('Error in contact route:', err);
    const errorMessage =
      err instanceof Error ? err.message : 'An unexpected error occurred.';

    return NextResponse.json(
      { error: errorMessage || 'An unexpected error occurred.' },
      { status: 500 }
    );
  }
}
