
-- Table for pre-printed QR codes
CREATE TABLE public.qrcodes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  assigned_to_disfraz_id UUID UNIQUE REFERENCES public.disfraces(id),
  assigned_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  batch_label TEXT CHECK (char_length(batch_label) <= 100)
);

-- Enable RLS
ALTER TABLE public.qrcodes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "public_select_qrcodes" ON public.qrcodes FOR SELECT USING (true);
CREATE POLICY "public_insert_qrcodes" ON public.qrcodes FOR INSERT WITH CHECK (true);
CREATE POLICY "public_update_qrcodes" ON public.qrcodes FOR UPDATE USING (true);

-- Index for quick lookup of unassigned QRs
CREATE INDEX idx_qrcodes_unassigned ON public.qrcodes (id) WHERE assigned_to_disfraz_id IS NULL;

-- When a disfraz is created with an ID matching a qrcode, auto-assign it
CREATE OR REPLACE FUNCTION public.fn_auto_assign_qr()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.qrcodes
  SET assigned_to_disfraz_id = NEW.id, assigned_at = now()
  WHERE id = NEW.id AND assigned_to_disfraz_id IS NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_auto_assign_qr
AFTER INSERT ON public.disfraces
FOR EACH ROW
EXECUTE FUNCTION public.fn_auto_assign_qr();
