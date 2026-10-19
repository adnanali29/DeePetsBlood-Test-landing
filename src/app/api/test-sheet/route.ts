import { NextRequest, NextResponse } from 'next/server';
import { sendLeadToGoogleSheet } from '@/lib/googleSheet';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { sheetUrl } = body;

    const testPayload = {
      consultationCode: `DEPE-TEST-${Math.floor(100 + Math.random() * 900)}`,
      timestamp: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
      name: 'Test Customer (Admin Diagnostics)',
      phone: '+91 9876543210',
      petType: 'Dog',
      category: 'Preventive Wellness',
      subTest: 'Wellness 360° — Adult Pet',
      price: 4999,
      city: 'Delhi NCR',
      pincode: '110001',
      date: new Date().toISOString().slice(0, 10),
      message: 'This is a test submission sent from the Admin Panel.',
      status: 'Active',
    };

    const result = await sendLeadToGoogleSheet(testPayload, sheetUrl);

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error || 'Failed to dispatch to Google Sheet' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: '✅ Test lead successfully recorded in your Google Sheet!',
      data: result.raw,
    });
  } catch (err: any) {
    console.error('POST /api/test-sheet error:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Internal server error while testing Google Sheet' },
      { status: 500 }
    );
  }
}
