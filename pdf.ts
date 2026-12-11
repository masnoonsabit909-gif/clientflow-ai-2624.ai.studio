import { jsPDF } from 'jspdf';
import type { Invoice, Proposal, Workspace } from '../types.ts';
import { formatCurrencyExact, formatDate } from './utils.ts';

export function exportInvoicePdf(invoice: Invoice, workspace: Workspace) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 48;
  let y = 52;

  // Header band
  doc.setFillColor(8, 11, 18);
  doc.rect(0, 0, pageWidth, 110, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(workspace.name || 'CLIENTFLOW AI', margin, 48);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  if (workspace.companyEmail) doc.text(workspace.companyEmail, margin, 66);
  if (workspace.companyAddress) doc.text(workspace.companyAddress.slice(0, 65), margin, 80);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('INVOICE', pageWidth - margin, 48, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text(invoice.invoiceNumber, pageWidth - margin, 68, { align: 'right' });
  doc.text(`Status: ${invoice.status.replace('_', ' ').toUpperCase()}`, pageWidth - margin, 84, {
    align: 'right',
  });

  y = 145;

  // Bill To & Dates
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('BILL TO', margin, y);
  doc.text('INVOICE DETAILS', pageWidth - 220, y);

  y += 16;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(invoice.clientName, margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Issue Date: ${formatDate(invoice.issueDate)}`, pageWidth - 220, y);

  y += 15;
  if (invoice.clientCompany) {
    doc.text(invoice.clientCompany, margin, y);
  }
  doc.text(`Due Date: ${formatDate(invoice.dueDate)}`, pageWidth - 220, y);

  y += 15;
  if (invoice.clientEmail) {
    doc.text(invoice.clientEmail, margin, y);
  }
  doc.text(`Terms: ${invoice.paymentTerms}`, pageWidth - 220, y);

  if (invoice.clientAddress) {
    y += 15;
    doc.text(invoice.clientAddress.slice(0, 60), margin, y);
  }

  y += 34;

  // Table header
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, pageWidth - margin * 2, 26, 'F');
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('DESCRIPTION', margin + 10, y + 17);
  doc.text('QTY', pageWidth - 200, y + 17, { align: 'right' });
  doc.text('UNIT PRICE', pageWidth - 125, y + 17, { align: 'right' });
  doc.text('AMOUNT', pageWidth - margin - 10, y + 17, { align: 'right' });

  y += 38;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);

  for (const item of invoice.items) {
    if (y > 720) {
      doc.addPage();
      y = 52;
    }
    const lines = doc.splitTextToSize(item.description, 260);
    doc.text(lines, margin + 10, y);
    doc.text(String(item.quantity), pageWidth - 200, y, { align: 'right' });
    doc.text(formatCurrencyExact(item.unitPriceCents, workspace.currency), pageWidth - 125, y, {
      align: 'right',
    });
    doc.text(
      formatCurrencyExact(item.lineTotalCents, workspace.currency),
      pageWidth - margin - 10,
      y,
      { align: 'right' },
    );
    y += Math.max(22, lines.length * 14 + 8);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y - 6, pageWidth - margin, y - 6);
  }

  y += 14;

  // Totals block
  const labelX = pageWidth - 200;
  const valX = pageWidth - margin - 10;

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal', labelX, y);
  doc.setTextColor(15, 23, 42);
  doc.text(formatCurrencyExact(invoice.subtotalCents, workspace.currency), valX, y, {
    align: 'right',
  });
  y += 18;

  if (invoice.discountCents > 0) {
    doc.setTextColor(71, 85, 105);
    doc.text('Discount', labelX, y);
    doc.setTextColor(15, 23, 42);
    doc.text(`-${formatCurrencyExact(invoice.discountCents, workspace.currency)}`, valX, y, {
      align: 'right',
    });
    y += 18;
  }

  if (invoice.taxRateBps > 0) {
    const taxable = Math.max(0, invoice.subtotalCents - invoice.discountCents);
    const taxCents = Math.round((taxable * invoice.taxRateBps) / 10000);
    doc.setTextColor(71, 85, 105);
    doc.text(`Tax (${(invoice.taxRateBps / 100).toFixed(1)}%)`, labelX, y);
    doc.setTextColor(15, 23, 42);
    doc.text(formatCurrencyExact(taxCents, workspace.currency), valX, y, { align: 'right' });
    y += 18;
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(labelX, y - 6, pageWidth - margin, y - 6);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Total', labelX, y);
  doc.text(formatCurrencyExact(invoice.totalCents, workspace.currency), valX, y, {
    align: 'right',
  });
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(22, 163, 74);
  doc.text('Paid to Date', labelX, y);
  doc.text(formatCurrencyExact(invoice.paidCents, workspace.currency), valX, y, {
    align: 'right',
  });
  y += 18;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Balance Due', labelX, y);
  doc.text(formatCurrencyExact(invoice.balanceDueCents, workspace.currency), valX, y, {
    align: 'right',
  });

  if (invoice.notes) {
    y += 38;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text('NOTES & PAYMENT INSTRUCTIONS', margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const noteLines = doc.splitTextToSize(invoice.notes, pageWidth - margin * 2);
    doc.text(noteLines, margin, y);
  }

  doc.save(`${invoice.invoiceNumber}.pdf`);
}

export function exportProposalPdf(proposal: Proposal, workspace: Workspace) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 48;
  let y = 52;

  doc.setFillColor(8, 11, 18);
  doc.rect(0, 0, pageWidth, 120, 'F');

  doc.setTextColor(59, 130, 246);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('PROJECT PROPOSAL', margin, 40);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.text(proposal.projectName, margin, 68);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Prepared by ${workspace.name} for ${proposal.clientName}${proposal.clientCompany ? ` (${proposal.clientCompany})` : ''}`,
    margin,
    92,
  );

  y = 152;

  const writeSection = (heading: string, body: string) => {
    if (!body.trim()) return;
    if (y > 700) {
      doc.addPage();
      y = 52;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(heading, margin, y);
    y += 16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(body, pageWidth - margin * 2);
    for (const line of lines) {
      if (y > 760) {
        doc.addPage();
        y = 52;
      }
      doc.text(line, margin, y);
      y += 14;
    }
    y += 16;
  };

  writeSection('01. Project Overview', proposal.projectDescription);
  writeSection('02. Scope of Work & Deliverables', proposal.scopeOfWork);
  writeSection('03. Timeline & Milestones', proposal.timeline);
  writeSection(
    '04. Investment',
    `Total Proposed Investment: ${formatCurrencyExact(proposal.pricingCents, workspace.currency)}`,
  );
  writeSection('05. Terms & Conditions', proposal.termsAndConditions);

  const safeName = proposal.projectName.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  doc.save(`proposal-${safeName || proposal.id}.pdf`);
}
