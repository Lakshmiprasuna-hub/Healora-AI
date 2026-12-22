import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { APP_CONFIG } from '../config/brand';
import type { InvoiceRecord } from '../types';

export function formatINR(amount: number, currency = 'INR'): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `₹${amount.toFixed(2)}`;
  }
}

export function exportInvoicePdf(invoice: InvoiceRecord): void {
  const doc = new jsPDF();
  doc.setFontSize(18);
  doc.text(APP_CONFIG.name, 14, 20);
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(APP_CONFIG.tagline, 14, 26);

  doc.setTextColor(15);
  doc.setFontSize(13);
  doc.text(`Invoice: ${invoice.invoiceCode}`, 14, 42);
  doc.setFontSize(10);
  doc.text(`Hospital: ${invoice.hospitalName || invoice.hospitalId}`, 14, 49);
  doc.text(`Issued Date: ${invoice.issuedDate}`, 14, 55);
  doc.text(`Status: ${invoice.status}`, 14, 61);
  doc.text(`Appointment ID: ${invoice.appointmentId}`, 14, 67);

  autoTable(doc, {
    startY: 76,
    head: [['Item', 'Amount']],
    body: [
      [invoice.description || 'Consultation Services', formatINR(invoice.totalAmount, invoice.currency)],
      ['Confirmed Insurance Coverage', `- ${formatINR(invoice.confirmedInsuranceAmount, invoice.currency)}`],
      ['Payments Already Received', `- ${formatINR(invoice.paidAmount, invoice.currency)}`],
      ['Patient Due Amount', formatINR(invoice.dueAmount, invoice.currency)],
    ],
  });

  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(
    'Formula: Patient Due = Total Bill - Confirmed Insurance Coverage - Payments Already Received.',
    14,
    doc.internal.pageSize.getHeight() - 18,
  );
  doc.save(`${invoice.invoiceCode}.pdf`);
}

export function exportTableCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportReportPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string,
): void {
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFontSize(16);
  doc.text(`${APP_CONFIG.name} — ${title}`, 14, 18);
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(subtitle, 14, 24);

  autoTable(doc, {
    startY: 32,
    head: [headers],
    body: rows.map((r) => r.map(String)),
    styles: { fontSize: 8 },
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
