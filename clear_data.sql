-- Clears business data. KEEPS stock and stock_movements. No table changes.
-- Permanent: back up first.
BEGIN;

DELETE FROM public.warranties;
DELETE FROM public.payments;
DELETE FROM public.jobs;
DELETE FROM public.customers;
DELETE FROM public.expenses;
DELETE FROM public.salaries;
DELETE FROM public.attendance;
DELETE FROM public.invoices;

-- Restart bill and invoice numbers (shop details are kept)
UPDATE public.settings
SET next_bill_number = 1, next_invoice_number = 1
WHERE id = 'global';

COMMIT;
