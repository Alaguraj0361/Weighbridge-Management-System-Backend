import PDFDocument from 'pdfkit';
import { Response } from 'express';

export const generateWeighmentPDF = (weighment: any, company: any, res: Response) => {
  const doc = new PDFDocument({ margin: 30, size: 'A4' });

  // Setup response headers for PDF download
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename=slip-${weighment.slipNumber}.pdf`);

  // Pipe the PDF content to Express response stream
  doc.pipe(res);

  // Brand Header
  doc.fillColor('#1a365d').fontSize(20).text(company.companyName, { align: 'center' });
  doc.fillColor('#4a5568').fontSize(9).text(company.address, { align: 'center' });
  doc.text(`Phone: ${company.phone} | GSTIN: ${company.gstNumber}`, { align: 'center' });
  doc.moveDown(1);

  // Horizontal divider
  doc.strokeColor('#cbd5e0').lineWidth(1).moveTo(30, doc.y).lineTo(565, doc.y).stroke();
  doc.moveDown(1);

  doc.fillColor('#2d3748').fontSize(14).text('WEIGHBRIDGE WEIGHT RECEIPT', { align: 'center', underline: true });
  doc.moveDown(1.5);

  // Transaction details in two columns
  const metaY = doc.y;
  doc.fontSize(10).fillColor('#2d3748');
  
  // Left Column
  doc.text(`Slip Number:`, 50, metaY);
  doc.font('Helvetica-Bold').text(weighment.slipNumber, 150, metaY);
  
  doc.font('Helvetica').text(`Vehicle Number:`, 50, metaY + 20);
  doc.font('Helvetica-Bold').text(weighment.vehicleNumber, 150, metaY + 20);
  
  doc.font('Helvetica').text(`Customer Name:`, 50, metaY + 40);
  doc.text(weighment.customer.name, 150, metaY + 40);
  
  doc.text(`Material Name:`, 50, metaY + 60);
  doc.text(weighment.material, 150, metaY + 60);

  // Right Column
  const grossDate = new Date(weighment.grossDateTime);
  const dateStr = grossDate.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const timeStr = grossDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  doc.font('Helvetica').text(`Date:`, 350, metaY);
  doc.text(dateStr, 440, metaY);
  
  doc.text(`Time:`, 350, metaY + 20);
  doc.text(timeStr, 440, metaY + 20);
  
  doc.text(`Slip Status:`, 350, metaY + 40);
  doc.font('Helvetica-Bold').text(weighment.status, 440, metaY + 40);
  
  doc.font('Helvetica').text(`Operator:`, 350, metaY + 60);
  doc.text(weighment.operator?.name || 'Operator', 440, metaY + 60);

  doc.moveDown(2);
  
  // Divider
  const divY = doc.y;
  doc.strokeColor('#cbd5e0').moveTo(30, divY).lineTo(565, divY).stroke();
  doc.moveDown(1.5);

  // Main Weights Ledger Table
  const tableY = doc.y;
  
  // Left: Weight details
  doc.fillColor('#1a365d').fontSize(12).text('Weight Ledger', 50, tableY, { underline: true });
  doc.fontSize(10).fillColor('#2d3748');
  
  doc.text(`Gross Weight:`, 50, tableY + 25);
  doc.text(`${weighment.grossWeight} kg`, 200, tableY + 25);

  doc.text(`Tare Weight:`, 50, tableY + 45);
  doc.text(weighment.tareWeight !== null ? `${weighment.tareWeight} kg` : 'PENDING', 200, tableY + 45);

  doc.strokeColor('#e2e8f0').moveTo(50, tableY + 65).lineTo(280, tableY + 65).stroke();
  
  doc.font('Helvetica-Bold').text(`Net Weight:`, 50, tableY + 75);
  doc.text(weighment.netWeight !== null ? `${weighment.netWeight} kg` : 'PENDING', 200, tableY + 75);

  // Right: Charges Breakdown
  doc.font('Helvetica').fillColor('#1a365d').fontSize(12).text('GST Invoice Summary', 350, tableY, { underline: true });
  doc.fontSize(10).fillColor('#2d3748');

  const baseCharge = weighment.charge || 0;
  const gstRate = weighment.gstRate || 0;
  const gstAmount = weighment.gstAmount || 0;
  const totalAmount = weighment.totalAmount || 0;

  doc.text(`Weighment Charge:`, 350, tableY + 25);
  doc.text(`INR ${baseCharge.toFixed(2)}`, 480, tableY + 25);

  doc.text(`GST (${gstRate}%):`, 350, tableY + 45);
  doc.text(`INR ${gstAmount.toFixed(2)}`, 480, tableY + 45);

  doc.strokeColor('#e2e8f0').moveTo(350, tableY + 65).lineTo(540, tableY + 65).stroke();

  doc.font('Helvetica-Bold').text(`Invoice Total:`, 350, tableY + 75);
  doc.text(`INR ${totalAmount.toFixed(2)}`, 480, tableY + 75);

  doc.moveDown(4);

  // Terms and Footer
  const footerY = doc.y + 40;
  doc.strokeColor('#cbd5e0').moveTo(30, footerY).lineTo(565, footerY).stroke();
  doc.moveDown(1);
  
  doc.font('Helvetica').fontSize(8).fillColor('#a0aec0').text('This is a computer generated weighment slip containing an integrated digital invoice.', { align: 'center' });
  doc.text('Smart Weighbridge Management System - Commercial Operations Copy.', { align: 'center' });

  // Finalize document writing
  doc.end();
};
export default generateWeighmentPDF;
