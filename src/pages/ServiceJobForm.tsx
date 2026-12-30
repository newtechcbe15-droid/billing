import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useForm, useWatch } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { localDB } from "@/lib/localDB";
import { serviceJobSchema, ServiceJobFormValues } from "@/schemas/validationSchema";
import { useServiceJobs } from "@/hooks/useServiceJobs";
import { deductInventoryForJob, detectReplacedPart } from "@/lib/inventoryService";
import { SignatureCanvas } from "@/components/service-job/SignatureCanvas";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isReturned } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { 
  User, 
  Smartphone, 
  Laptop, 
  Monitor, 
  Wallet, 
  BadgeCheck, 
  Check, 
  Loader2, 
  Printer, 
  Calendar,
  Lock,
  Trash2
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

import { useStaffRoster } from "@/lib/staffRoster";

const BRAND_OPTIONS = ["Samsung", "Apple", "Realme", "Vivo", "Oppo", "Xiaomi", "Motorola", "OnePlus", "Google", "Nokia", "Asus", "Sony", "Huawei", "Honor", "Nothing", "Poco", "IQOO", "Dell", "HP", "Lenovo", "Acer", "MSI", "Microsoft", "Razer", "Gigabyte", "LG", "Fujitsu", "Panasonic", "Toshiba", "Other"];
const ACCESSORIES_OPTIONS = ["Charger"];
const EXTRA_BILLERS = ["Owner", "Harshini"];

const MOBILE_PRESET_COMPLAINTS = [
  "Dead",
  "Display",
  "CC",
  "Battery",
  "IC",
  "Waterlock",
  "Motherboard",
  "Camera",
  "Flashing",
  "Repaste",
  "Other"
];

const LAPTOP_PRESET_COMPLAINTS = [
  "Dead",
  "No Display",
  "Battery",
  "Keyboard",
  "Motherboard",
  "Charging Port / CC",
  "Hinges / Body",
  "OS / Software",
  "Repaste / Overheating",
  "Other"
];

const PC_PRESET_COMPLAINTS = [
  "Dead",
  "No Display",
  "SMPS / Power",
  "Motherboard",
  "RAM / Storage",
  "OS / Software",
  "Repaste / Overheating",
  "Other"
];

const getDevicePresets = (deviceType: string) => {
  if (deviceType === "Laptop") return LAPTOP_PRESET_COMPLAINTS;
  if (deviceType === "PC") return PC_PRESET_COMPLAINTS;
  return MOBILE_PRESET_COMPLAINTS;
};

export default function ServiceJobForm() {
  const { id } = useParams<{ id: string }>();
  const isEditMode = !!id;

  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { staffList } = useStaffRoster();
  const { useCreateJobMutation, useUpdateFullJobMutation, useNextBillNumber, useSingleJobQuery, useDeleteJobMutation } = useServiceJobs();
  
  const createJobMutation = useCreateJobMutation();
  const updateJobMutation = useUpdateFullJobMutation();
  const deleteJobMutation = useDeleteJobMutation();
  const { data: existingJob, isLoading: loadingExistingJob } = useSingleJobQuery(id);
  const { data: nextBillNumber, isLoading: loadingBillNumber } = useNextBillNumber();

  const [customerId, setCustomerId] = useState<string | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [existingCustomerFound, setExistingCustomerFound] = useState<string | null>(null);
  
  // States for the Bill Modal
  const [isBillModalOpen, setIsBillModalOpen] = useState(false);
  const [submittedJobData, setSubmittedJobData] = useState<any>(null);

  // States for Complaint Selector
  const [selectedComplaintPreset, setSelectedComplaintPreset] = useState<string>("");
  const [waterlockExtras, setWaterlockExtras] = useState<string[]>([]);

  const { register, handleSubmit, control, setValue, watch, reset, setFocus, formState: { errors } } = useForm<ServiceJobFormValues>({
    resolver: zodResolver(serviceJobSchema),
    defaultValues: {
      accessoriesReceived: [],
      status: "Collected",
      deviceType: "Mobile",
      brand: "Samsung",
      technicianAssigned: "Suresh",
      billedBy: "Suresh",
      estimatedAmount: 0,
      advancePaid: 0,
      amountCollected: 0,
      discount: 0,
      taxPercentage: 0,
      paymentMethod: "Cash",
      splitCashAmount: 0,
      splitGPayAmount: 0,
      warrantyDuration: "No Warranty",
      customWarrantyDays: 0,
      jobDate: new Date().toISOString().split('T')[0]
    }
  });

  useEffect(() => {
    if (!isEditMode && nextBillNumber) {
      setValue("billNumber", nextBillNumber);
    }
  }, [nextBillNumber, setValue, isEditMode]);

  useEffect(() => {
    if (isEditMode && existingJob) {
      setCustomerId(existingJob.customers?.id || null);
      reset({
        billNumber: existingJob.bill_number,
        jobDate: existingJob.created_at.split('T')[0],
        customerName: existingJob.customers?.name || "",
        mobileNumber: existingJob.customers?.mobile_number || "",
        alternativeNumber: (existingJob.customers as any)?.alternative_number || "",
        email: (existingJob.customers as any)?.email || "",
        address: existingJob.customers?.address || "",
        gstNumber: (existingJob.customers as any)?.gst_number || "",
        customerNotes: (existingJob.customers as any)?.customer_notes || "",
        deviceType: (existingJob as any).device_type || existingJob.deviceType,
        brand: existingJob.brand,
        model: existingJob.model,
        imeiSerialNumber: (existingJob as any).imei_serial_number || "",
        devicePasswordPin: (existingJob as any).device_password_pin || "",
        accessoriesReceived: (existingJob as any).accessories_received || [],
        deviceCondition: (existingJob as any).device_condition || "",
        complaint: (existingJob as any).complaint || "",
        technicianAssigned: (existingJob as any).technician_assigned || existingJob.technicianAssigned,
        estimatedDeliveryDate: (existingJob as any).estimated_delivery_date || "",
        status: existingJob.status as any,
        returnReason: (existingJob as any).return_reason || "",
        returnReasonOther: (existingJob as any).return_reason_other || "",
        estimatedAmount: existingJob.payments?.estimated_amount || 0,
        advancePaid: existingJob.payments?.advance_paid || 0,
        amountCollected: existingJob.payments?.amount_collected || 0,
        discount: existingJob.payments?.discount || 0,
        taxPercentage: existingJob.payments?.tax_percentage || 0,
        paymentMethod: existingJob.payments?.payment_method === "UPI"
          ? "GPay"
          : (existingJob.payments?.payment_method as any) || "Cash",
        splitCashAmount: (existingJob.payments as any)?.split_cash || 0,
        splitGPayAmount: (existingJob.payments as any)?.split_gpay || 0,
        deliveredBy: (existingJob as any).delivered_by || "",
        receivedBy: (existingJob as any).received_by || "",
        customerSignature: (existingJob as any).customer_signature || "",
        deliveryRemarks: (existingJob as any).delivery_remarks || "",
        sparePartSupplier: (existingJob as any).spare_part_supplier || "",
        warrantyDuration: existingJob.warranties?.warranty_duration as any || "No Warranty",
        customWarrantyDays: (existingJob as any).custom_warranty_days || 0,
        billedBy: (existingJob as any).billed_by || "Suresh"
      });
      
      // Initialize Complaint Preset State if it matches a preset
      const device = (existingJob as any).device_type || existingJob.deviceType || "Mobile";
      const comp = (existingJob as any).complaint || "";
      if (comp.startsWith("Waterlock")) {
        setSelectedComplaintPreset("Waterlock");
        const extras: string[] = [];
        if (comp.toLowerCase().includes("display")) extras.push("Display");
        if (comp.toLowerCase().includes("cc")) extras.push("CC");
        if (comp.toLowerCase().includes("battery")) extras.push("Battery");
        setWaterlockExtras(extras);
      } else {
        const presets = getDevicePresets(device);
        if (presets.filter(p => p !== "Other").includes(comp)) {
          setSelectedComplaintPreset(comp);
        } else if (comp) {
          setSelectedComplaintPreset("Other");
        }
      }
    }
  }, [isEditMode, existingJob, reset]);

  // Global Dynamic Observers
  const currentStatus = useWatch({ control, name: "status" });
  const accessoriesReceived = watch("accessoriesReceived") || [];
  const currentDeviceType = watch("deviceType") || "Mobile";
  const currentComplaint = watch("complaint") || "";

  // Check if current job consumes stock parts
  const consumesStock =
    currentDeviceType === "Mobile" && detectReplacedPart(currentComplaint) !== null;

  // Split payment: same rule as the delivery page, Collected = Cash part + GPay part
  const isSplit = watch("paymentMethod") === "Split";
  const splitCash = watch("splitCashAmount");
  const splitGPay = watch("splitGPayAmount");
  useEffect(() => {
    if (!isSplit) return;
    const totalSplit = (Number(splitCash) || 0) + (Number(splitGPay) || 0);
    setValue("amountCollected", totalSplit);
  }, [isSplit, splitCash, splitGPay, setValue]);

  // Reactive financial calculations
  const estAmt = Number(watch("estimatedAmount") || 0);
  const advPaid = Number(watch("advancePaid") || 0);
  const amtColl = Number(watch("amountCollected") || 0);
  const disc = Number(watch("discount") || 0);
  const taxPct = Number(watch("taxPercentage") || 0);

  const calculatedBalance = React.useMemo(() => {
    const subtotal = Math.max(0, estAmt - disc);
    const taxAmt = subtotal * (taxPct / 100);
    const netTotal = subtotal + taxAmt;
    const paidTotal = advPaid + amtColl;
    const balance = isReturned(currentStatus) ? 0 : Math.max(0, netTotal - paidTotal);

    let status = "Unpaid";
    if (paidTotal >= netTotal && netTotal > 0) {
      status = "Paid";
    } else if (paidTotal > 0) {
      status = "Partially Paid";
    }

    return { subtotal, netTotal, balance, status, paidTotal };
  }, [estAmt, advPaid, amtColl, disc, taxPct, currentStatus]);

  // Customer Mobile Lookup
  const runCustomerLookup = async (phone: string) => {
    if (phone.length !== 10) {
      setExistingCustomerFound(null);
      return;
    }
    const customers = await localDB.customers.getAll();
    const data = customers.find((c: any) => c.mobile_number === phone);
    // Alternative number and address are not shown on this page. On a new ticket,
    // never carry them over from a previously looked-up customer.
    if (!isEditMode) {
      setValue("alternativeNumber", "");
      setValue("address", "");
      setValue("email", "");
      setValue("gstNumber", "");
      setValue("customerNotes", "");
    }
    if (data) {
      setCustomerId(data.id);
      setExistingCustomerFound(data.name);
      setValue("customerName", data.name, { shouldValidate: true });
      if (data.alternative_number) setValue("alternativeNumber", data.alternative_number);
      if (data.email) setValue("email", data.email);
      if (data.address) setValue("address", data.address);
      if (data.gst_number) setValue("gstNumber", data.gst_number);
      if (data.customer_notes) setValue("customerNotes", data.customer_notes);
      toast({ title: "Profile Linked", description: `Auto-populated fields for client: ${data.name}` });
    } else {
      setExistingCustomerFound(null);
    }
  };

  const handleAccessoryToggle = (value: string) => {
    const nextValue = accessoriesReceived.includes(value)
      ? accessoriesReceived.filter((v) => v !== value)
      : [...accessoriesReceived, value];
    setValue("accessoriesReceived", nextValue);
  };

  const waterlockText = (extras: string[]) =>
    extras.length > 0 ? `Waterlock (${extras.join(", ")})` : "Waterlock";

  const handleWaterlockExtraToggle = (value: string) => {
    const next = waterlockExtras.includes(value)
      ? waterlockExtras.filter((v) => v !== value)
      : [...waterlockExtras, value];
    setWaterlockExtras(next);
    setValue("complaint", waterlockText(next), { shouldValidate: true });
  };

  const handleComplaintPreset = (preset: string) => {
    setSelectedComplaintPreset(preset);
    if (preset === "Other") {
      // Clear chip-generated text so the user can type; keep anything hand-written
      const generated =
        getDevicePresets(currentDeviceType).includes(currentComplaint) ||
        currentComplaint === waterlockText(waterlockExtras);
      if (generated) setValue("complaint", "");
      setFocus("complaint");
      return;
    }
    setValue("complaint", preset === "Waterlock" ? waterlockText(waterlockExtras) : preset, {
      shouldValidate: true,
    });
  };

  const handleSetSequence = async () => {
    const currentBill = watch("billNumber");
    if (!currentBill) return;
    const match = currentBill.match(/\d+$/);
    if (match) {
      const currentNum = parseInt(match[0], 10);
      const formattedCurrent = currentNum.toString().padStart(5, '0');
      const nextNum = currentNum + 1;
      const formattedNext = nextNum.toString().padStart(5, '0');
      try {
        const settings = await localDB.settings.get();
        settings.next_bill_number = nextNum;
        await localDB.settings.save(settings);
        setValue("billNumber", formattedCurrent, { shouldValidate: true });
        queryClient.invalidateQueries({ queryKey: ["nextBillNumber"] });
        toast({ 
          title: "Sequence Updated", 
          description: `Current bill set to #${formattedCurrent}. Next job bill number will automatically be #${formattedNext}.` 
        });
      } catch (err: any) {
        toast({ variant: "destructive", title: "Update Failed", description: err.message || "Failed to update sequence." });
      }
    } else {
      toast({ variant: "destructive", title: "Invalid Format", description: "Please enter a valid bill number with digits." });
    }
  };

  const handleDeleteJob = () => {
    if (!id) return;
    deleteJobMutation.mutate(id, {
      onSuccess: () => {
        setIsDeleteDialogOpen(false);
        navigate("/jobs");
      }
    });
  };

  const handleStockDeduction = async (
    data: ServiceJobFormValues,
    jobId?: string,
    alreadyDeducted?: boolean
  ) => {
    if (data.status !== "Delivered" || alreadyDeducted) return;
    // Honor "-- Do Not Deduct Stock --" when the supplier selector is shown and left blank
    if (consumesStock && !data.sparePartSupplier) return;

    try {
      const result = await deductInventoryForJob({
        id: jobId,
        bill_number: data.billNumber,
        brand: data.brand,
        model: data.model,
        complaint: data.complaint,
        spare_part_supplier: data.sparePartSupplier,
        device_type: data.deviceType,
        inventory_deducted: Boolean(alreadyDeducted),
        performed_by: data.deliveredBy || data.billedBy,
      });
      if (result.deducted) {
        if (jobId) {
          await localDB.jobs.update(jobId, {
            inventory_deducted: true,
            inventory_deducted_part: result.partName || null,
          });
        }
        if (result.message) {
          toast({ title: "Inventory Updated", description: result.message });
        }
        queryClient.invalidateQueries({ queryKey: ["stocks"] });
        queryClient.invalidateQueries({ queryKey: ["stockMovements"] });
        queryClient.invalidateQueries({ queryKey: ["serviceJobs"] });
        if (jobId) {
          queryClient.invalidateQueries({ queryKey: ["serviceJob", jobId] });
        }
      }
    } catch (err: any) {
      console.error("Stock update failed", err);
      toast({
        variant: "destructive",
        title: "Inventory Deduction Failed",
        description: err?.message || "Could not update stock automatically.",
      });
    }
  };

  const onFormSubmit = async (data: ServiceJobFormValues) => {
    const currentBill = data.billNumber;
    const alreadyDeducted = Boolean((existingJob as any)?.inventory_deducted);
    // In edit mode always UPDATE — never fall through to create — even if the
    // customer join was missing (which previously duplicated the job). The
    // update mutation re-links or creates a customer when needed.
    if (isEditMode && id) {
      const effectiveCustomerId = customerId || (existingJob as any)?.customer_id || "";
      updateJobMutation.mutate({ id, values: data, customerId: effectiveCustomerId }, {
        onSuccess: () => {
          toast({ title: "Update Complete", description: "Service ticket and financial logs updated." });
          handleStockDeduction(data, id, alreadyDeducted);
          setSubmittedJobData({ ...data, id, billNumber: currentBill });
          setIsBillModalOpen(true);
        }
      });
    } else {
      createJobMutation.mutate(data, {
        onSuccess: (newData) => {
          toast({ title: "Ticket Created", description: "Service ticket registered successfully." });
          handleStockDeduction(data, newData?.id, false);
          setSubmittedJobData({ ...data, id: newData?.id || 'NEW', billNumber: currentBill });
          setIsBillModalOpen(true);
        }
      });
    }
  };

  const handleCloseModalAndNavigate = () => {
    setIsBillModalOpen(false);
    navigate("/jobs");
  };

  const handlePrintModal = () => {
    window.print();
  };

  const onFormError = (errs: any) => {
    console.error("Form Errors:", errs);
    toast({ variant: "destructive", title: "Validation Error", description: "Please review the highlighted fields." });
  };

  if (isEditMode && loadingExistingJob) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-xs font-mono text-muted-foreground tracking-wide">Loading ticket history...</p>
      </div>
    );
  }

  return (
    <div className="space-y-2 max-w-6xl mx-auto lg:-my-3 lg:flex lg:flex-col lg:min-h-[calc(100vh-1.5rem)]">
      {/* Page Title & Status Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/80 pb-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-primary" />
            <h1 className="text-lg font-semibold tracking-tight text-foreground">
              {isEditMode ? `Edit Service Job #${watch("billNumber") || ""}` : "New Service Job & Billing"}
            </h1>
          </div>
          <p className="hidden">
            {isEditMode 
              ? "Modify existing ticket attributes, diagnosis, and financial settlement." 
              : "Register customer device, issue diagnosis, and generate service receipt."}
          </p>
        </div>

        {/* Bill Sequence and Date Controls */}
        <div className="flex items-center gap-3 bg-card/80 border border-border/80 p-1.5 px-3 rounded-2xl shadow-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono font-bold uppercase text-muted-foreground">Bill #</span>
            {loadingBillNumber ? (
              <span className="w-16 h-6 bg-muted/60 animate-pulse rounded" />
            ) : (
              <div className="flex items-center gap-1">
                <Input 
                  {...register("billNumber")} 
                  className="h-7 w-20 text-xs font-mono font-black text-center bg-muted/50 border-border/60 shadow-none px-1" 
                />
                <Button 
                  type="button" 
                  variant="outline" 
                  size="sm"
                  onClick={handleSetSequence} 
                  className="h-7 px-2 text-[10px] font-bold rounded-lg"
                  title="Format current bill and set next job sequence"
                >
                  Set
                </Button>
              </div>
            )}
          </div>

          <div className="h-4 w-px bg-border/80" />

          <div className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
            <Input 
              type="date" 
              {...register("jobDate")} 
              className="h-7 w-32 text-xs font-mono font-semibold bg-muted/50 border-border/60 shadow-none px-2" 
            />
          </div>

          {isEditMode && (
            <>
              <div className="h-4 w-px bg-border/80" />
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setIsDeleteDialogOpen(true)}
                className="h-7 px-2.5 text-[11px] font-bold gap-1 rounded-xl shadow-xs"
                title="Delete this service job"
              >
                <Trash2 className="w-3 h-3" />
                <span className="hidden sm:inline">Delete</span>
              </Button>
            </>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit(onFormSubmit, onFormError)} className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:flex-1">
        
        {/* LEFT COLUMN: Customer + Device + Lifecycle (2 Spans) */}
        <div className="lg:col-span-2 space-y-4 lg:flex lg:flex-col">

          {/* CARD 1: CUSTOMER PROFILE */}
          <Card className="cockpit-card rounded-2xl overflow-hidden">
            <CardHeader className="px-4 py-2.5 space-y-0 border-b border-border/60 bg-muted/20 flex flex-row items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <User className="w-4 h-4" />
                </div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Customer Profile
                </CardTitle>
              </div>

              {existingCustomerFound && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                  <Check className="w-3 h-3" /> Returning Client: {existingCustomerFound}
                </span>
              )}
            </CardHeader>
            <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold block mb-1.5 text-foreground">
                  Mobile Number <span className="text-rose-500">*</span>
                </label>
                <Input 
                  {...register("mobileNumber")} 
                  placeholder="Primary 10-digit mobile" 
                  maxLength={10}
                  className="h-9 text-xs font-mono rounded-xl"
                  onChange={(e) => { 
                    register("mobileNumber").onChange(e); 
                    runCustomerLookup(e.target.value); 
                  }} 
                />
                {errors.mobileNumber && (
                  <p className="text-[10px] text-rose-500 font-medium mt-1">{errors.mobileNumber.message}</p>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold block mb-1.5 text-foreground">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <Input 
                  {...register("customerName")} 
                  placeholder="Customer Full Name" 
                  className="h-9 text-xs rounded-xl"
                />
                {errors.customerName && (
                  <p className="text-[10px] text-rose-500 font-medium mt-1">{errors.customerName.message}</p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* CARD 2: HARDWARE ASSET & DIAGNOSTICS */}
          <Card className="cockpit-card rounded-2xl overflow-hidden lg:flex-1 lg:flex lg:flex-col">
            <CardHeader className="px-4 py-2.5 space-y-0 border-b border-border/60 bg-muted/20 flex flex-row items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Smartphone className="w-4 h-4" />
                </div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Device Hardware & Diagnostics
                </CardTitle>
              </div>

              {/* Device Type Selector Pills */}
              <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-xl border border-border/60">
                {(["Mobile", "Laptop", "PC"] as const).map((type) => {
                  const isSelected = currentDeviceType === type;
                  const Icon = type === "Mobile" ? Smartphone : type === "Laptop" ? Laptop : Monitor;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        setValue("deviceType", type, { shouldValidate: true });
                        const newPresets = getDevicePresets(type);
                        if (selectedComplaintPreset && !newPresets.includes(selectedComplaintPreset)) {
                          setSelectedComplaintPreset("");
                          setValue("complaint", "", { shouldValidate: false });
                        }
                      }}
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                        isSelected
                          ? "bg-primary text-primary-foreground shadow-sm shadow-primary/30"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{type}</span>
                    </button>
                  );
                })}
              </div>
            </CardHeader>
            <CardContent className="p-4 space-y-5 lg:flex-1 lg:flex lg:flex-col">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <label className="text-xs font-semibold block mb-1.5 text-foreground">
                    Brand <span className="text-rose-500">*</span>
                  </label>
                  <select 
                    {...register("brand")} 
                    className="w-full border border-input rounded-xl px-3 bg-background text-xs font-semibold h-9 outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    {BRAND_OPTIONS.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold block mb-1.5 text-foreground">
                    Model <span className="text-rose-500">*</span>
                  </label>
                  <Input 
                    {...register("model")} 
                    placeholder="e.g. iPhone 15, ThinkPad X1" 
                    className="h-9 text-xs rounded-xl font-medium"
                  />
                  {errors.model && (
                    <p className="text-[10px] text-rose-500 font-medium mt-1">{errors.model.message}</p>
                  )}
                </div>

                <div>
                  <label className="text-xs font-semibold block mb-1.5 text-foreground flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>Password / PIN</span>
                  </label>
                  <Input 
                    {...register("devicePasswordPin")} 
                    placeholder="Screen lock / PIN" 
                    className="h-9 text-xs font-mono rounded-xl"
                  />
                </div>

              {/* Accessories Received Chips */}
              <div>
                <label className="text-xs font-semibold block mb-1.5 text-foreground">
                  Accessories Received
                </label>
                <div className="flex flex-wrap items-center gap-2 h-9">
                  {ACCESSORIES_OPTIONS.map((acc) => {
                    const isChecked = accessoriesReceived.includes(acc);
                    return (
                      <button
                        type="button"
                        key={acc}
                        onClick={() => handleAccessoryToggle(acc)}
                        className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all select-none ${
                          isChecked
                            ? "bg-primary text-primary-foreground shadow-xs shadow-primary/20 scale-[1.02]"
                            : "bg-background border border-border/80 text-muted-foreground hover:text-foreground hover:bg-muted/50"
                        }`}
                      >
                        <div className={`w-3.5 h-3.5 rounded flex items-center justify-center ${isChecked ? "bg-white/20 text-white" : "border border-border"}`}>
                          {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </div>
                        <span>{acc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              </div>

              {/* Customer Complaint Section */}
              <div className="lg:flex-1 lg:flex lg:flex-col">
                <label className="text-xs font-semibold block mb-1.5 text-foreground">
                  Customer Complaint / Reported Problem <span className="text-rose-500">*</span>
                </label>

                <div className="space-y-3 lg:flex-1 lg:flex lg:flex-col">
                  {/* Preset Shortcut Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {getDevicePresets(currentDeviceType).map((c) => {
                      const isSelected = selectedComplaintPreset === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => handleComplaintPreset(c)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all select-none ${
                            isSelected
                              ? "bg-indigo-600 text-white shadow-sm shadow-indigo-500/25 scale-[1.02]"
                              : "bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted border border-border/60"
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>

                  {/* Waterlock Additional Sub-issues for Mobile */}
                  {currentDeviceType === "Mobile" && selectedComplaintPreset === "Waterlock" && (
                    <div className="p-3 bg-blue-50/50 dark:bg-blue-950/20 rounded-xl border border-blue-200 dark:border-blue-900/40 space-y-2 animate-fadeIn">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 block">
                        Waterlock Damaged Sub-parts:
                      </span>
                      <div className="flex gap-2">
                        {["Display", "CC", "Battery"].map((extra) => (
                          <button
                            key={extra}
                            type="button"
                            onClick={() => handleWaterlockExtraToggle(extra)}
                            className={`text-xs px-3 py-1 rounded-lg font-bold transition-all ${
                              waterlockExtras.includes(extra)
                                ? "bg-blue-600 text-white shadow-xs"
                                : "bg-card border border-border text-muted-foreground hover:bg-muted"
                            }`}
                          >
                            + {extra}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Complaint text: always visible, chips fill it in */}
                  <textarea
                    {...register("complaint")}
                    placeholder="Pick an option above or type the problem..."
                    className="w-full border border-input rounded-xl px-3 py-2 text-xs bg-background min-h-16 lg:flex-1 resize-none outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
                {errors.complaint && (
                  <p className="text-[10px] text-rose-500 font-medium mt-1">{errors.complaint.message}</p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* CARD 3: HANDOVER & SIGNATURE (When status is Delivered) */}
          {currentStatus === "Delivered" && (
            <Card className="cockpit-card rounded-2xl overflow-hidden animate-slideUp">
              <CardHeader className="px-4 py-2.5 space-y-0 border-b border-border/60 bg-muted/20 flex flex-row items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <BadgeCheck className="w-4 h-4" />
                </div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Delivery Handover & Recipient
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold block mb-1.5 text-foreground">Delivered By</label>
                    <select 
                      {...register("deliveredBy")} 
                      className="w-full border border-input rounded-xl px-3 bg-background text-xs font-semibold h-9 outline-none"
                    >
                      {[...staffList, "Unassigned"].map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1.5 text-foreground">
                      Received By <span className="text-rose-500">*</span>
                    </label>
                    <Input 
                      {...register("receivedBy")} 
                      placeholder="Name of recipient" 
                      className="h-9 text-xs rounded-xl"
                    />
                    {errors.receivedBy && (
                      <p className="text-[10px] text-rose-500 font-medium mt-1">{errors.receivedBy.message}</p>
                    )}
                  </div>

                  {consumesStock && (
                    <div className="sm:col-span-2 p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/20">
                      <label className="text-xs font-bold block mb-1.5 text-blue-600 dark:text-blue-400">
                        Spare Part Supplier (Auto-Stock Deduction)
                      </label>
                      <select 
                        {...register("sparePartSupplier")} 
                        className="w-full border border-blue-300 dark:border-blue-800 rounded-xl px-3 bg-background text-xs font-bold h-9 outline-none"
                      >
                        <option value="">-- Do Not Deduct Stock --</option>
                        <option value="Kaveri">Kaveri</option>
                        <option value="Surya">Surya</option>
                        <option value="Bangalore">Bangalore</option>
                        <option value="Cell Care">Cell Care</option>
                        <option value="Local">Local</option>
                      </select>
                      <p className="text-[10px] text-muted-foreground mt-1">
                        Saving as Delivered will automatically decrement 1 part from the chosen supplier's inventory.
                      </p>
                    </div>
                  )}
                </div>

                <div className="pt-2">
                  <label className="text-xs font-semibold block mb-1.5 text-foreground">Customer Signature</label>
                  <SignatureCanvas onSaveSignature={(base64: string) => setValue("customerSignature", base64)} />
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* RIGHT COLUMN: Sticky Financial Summary & Actions (1 Span) */}
        <div className="lg:flex lg:flex-col">

          {/* FINANCIAL ACCOUNTING CARD */}
          <Card className="cockpit-card rounded-2xl overflow-hidden lg:flex-1 lg:flex lg:flex-col">
            <CardHeader className="px-4 py-2.5 space-y-0 border-b border-border/60 bg-muted/20 flex flex-row items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </div>
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-foreground">
                Financial Settlement
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3 lg:flex-1 lg:flex lg:flex-col lg:justify-between">
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-semibold block mb-1.5 text-foreground">
                    Estimated Cost (₹)
                  </label>
                  <Input 
                    type="number" 
                    step="any"
                    {...register("estimatedAmount")} 
                    className="h-9 text-sm font-mono font-bold rounded-xl"
                  />
                  {errors.estimatedAmount && (
                    <p className="text-[10px] text-rose-500 font-medium mt-1">{errors.estimatedAmount.message}</p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold block mb-1.5 text-foreground">
                      Advance Paid (₹)
                    </label>
                    <Input 
                      type="number" 
                      step="any"
                      {...register("advancePaid")} 
                      className="h-9 text-xs font-mono font-medium rounded-xl"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold block mb-1.5 text-foreground">
                      Collected (₹)
                    </label>
                    <Input 
                      type="number" 
                      step="any"
                      {...register("amountCollected")} 
                      readOnly={isSplit}
                      className="h-9 text-xs font-mono font-medium rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Real-time Dynamic Financial Breakdown Pill */}
              <div className="px-3 py-2 rounded-xl bg-muted/40 border border-border/80 space-y-1">
                <div className="flex justify-between text-xs font-medium text-muted-foreground">
                  <span>Net Payable</span>
                  <span className="font-mono font-bold text-foreground">₹{calculatedBalance.netTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-xs font-medium text-muted-foreground">
                  <span>Paid Total</span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    ₹{calculatedBalance.paidTotal.toFixed(2)}
                  </span>
                </div>
                <div className="h-px bg-border/80" />
                <div className="flex justify-between items-center pt-0.5">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                      Balance Due
                    </span>
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-primary/10 text-primary">
                      {calculatedBalance.status}
                    </span>
                  </div>
                  <span className={`text-xl font-black font-mono ${calculatedBalance.balance > 0 ? "text-rose-500" : "text-emerald-500"}`}>
                    ₹{calculatedBalance.balance.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Billed By & Payment Method */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold block mb-1.5 text-foreground">Billed By</label>
                  <select 
                    {...register("billedBy")} 
                    className="w-full border border-input rounded-xl px-2.5 bg-background text-xs font-semibold h-9 outline-none"
                  >
                    {Array.from(new Set([...staffList, ...EXTRA_BILLERS, "Unassigned"])).map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold block mb-1.5 text-foreground">Payment Method</label>
                  <select 
                    {...register("paymentMethod")} 
                    className="w-full border border-input rounded-xl px-2.5 bg-background text-xs font-semibold h-9 outline-none"
                  >
                    <option value="Cash">Cash</option>
                    <option value="GPay">GPay</option>
                    <option value="Split">Split (Cash + GPay)</option>
                    {/* Keep an older ticket's saved method instead of silently changing it */}
                    {!["Cash", "GPay", "Split"].includes(watch("paymentMethod")) && (
                      <option value={watch("paymentMethod")}>{watch("paymentMethod")}</option>
                    )}
                  </select>
                </div>
              </div>

              {isSplit && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold block mb-1.5 text-foreground">Cash Part (₹)</label>
                    <Input type="number" step="any" {...register("splitCashAmount")} className="h-9 text-xs font-mono rounded-xl" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1.5 text-foreground">GPay Part (₹)</label>
                    <Input type="number" step="any" {...register("splitGPayAmount")} className="h-9 text-xs font-mono rounded-xl" />
                  </div>
                </div>
              )}

              {/* Primary Action Buttons */}
              <div className="flex flex-row-reverse gap-2">
                <Button 
                  type="submit" 
                  disabled={createJobMutation.isPending || updateJobMutation.isPending} 
                  className="flex-1 h-9 text-xs font-black uppercase tracking-wider bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl shadow-lg shadow-blue-500/25 active:scale-[0.98] transition-all"
                >
                  {createJobMutation.isPending || updateJobMutation.isPending ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> Saving...
                    </span>
                  ) : isEditMode ? (
                    "Update Service Job"
                  ) : (
                    "Save & Generate Receipt"
                  )}
                </Button>

                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={() => navigate(-1)} 
                  className="h-9 text-xs font-semibold rounded-xl"
                >
                  Cancel
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </form>

      {/* SERVICE JOB RECEIPT POPUP DIALOG */}
      <Dialog open={isBillModalOpen} onOpenChange={(open) => !open && handleCloseModalAndNavigate()}>
        {isBillModalOpen && (
          <style>
            {`
              @media print {
                @page { size: 10cm 15cm; margin: 0; }
                body { margin: 0; padding: 0; background: #fff; }
                #root { display: none !important; }
                .print-bill-container { 
                  position: absolute !important;
                  left: 0 !important;
                  top: 0 !important;
                  transform: none !important;
                  width: 10cm !important; 
                  height: 15cm !important; 
                  padding: 8mm !important; 
                  margin: 0 !important; 
                  overflow: hidden;
                  box-sizing: border-box;
                }
              }
            `}
          </style>
        )}
        <DialogContent className="sm:max-w-[420px] print-bill-container bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-black uppercase text-center border-b pb-3 mb-1 print-hidden text-foreground">
              Service Job Receipt Preview
            </DialogTitle>
          </DialogHeader>
          
          {submittedJobData && (
            <div className="space-y-3.5 text-xs print-section">
              {/* Receipt Header */}
              <div className="text-center pb-2.5 border-b-2 border-dashed border-border/80">
                <h2 className="text-base font-black uppercase text-foreground">NEW TECHNOLOGY</h2>
                <p className="text-[10px] text-muted-foreground">Mobile & Laptop Service Centre • Singanallur</p>
                <div className="mt-2 mb-1 flex flex-col items-center justify-center">
                  <span className="text-[9px] text-muted-foreground font-mono uppercase tracking-widest font-bold">Ticket No</span>
                  <span className="text-2xl font-black font-mono text-primary leading-none mt-0.5">{submittedJobData.billNumber}</span>
                </div>
                <p className="text-[10px] text-muted-foreground font-mono">Date: {submittedJobData.jobDate}</p>
              </div>

              {/* Customer & Asset Summary */}
              <div className="grid grid-cols-2 gap-3 bg-muted/20 p-2.5 rounded-xl border border-border/60">
                <div>
                  <p className="text-[9px] text-muted-foreground uppercase tracking-wider font-bold mb-0.5">Customer</p>
                  <p className="font-bold text-xs text-foreground">{submittedJobData.customerName}</p>
                  <p className="font-mono text-[10px] text-muted-foreground">{submittedJobData.mobileNumber}</p>
                </div>
                <div className="text-right">
                  <p className="text-[9px] text-muted-foreground uppercase tracking-wider font-bold mb-0.5">Asset</p>
                  <p className="font-bold text-xs text-foreground">{submittedJobData.brand} {submittedJobData.model}</p>
                  <p className="text-[10px] text-muted-foreground capitalize">{submittedJobData.deviceType}</p>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-muted/30 border border-border/60">
                <p className="text-[9px] text-muted-foreground uppercase tracking-wider font-bold mb-0.5">Reported Defect</p>
                <p className="text-[11px] font-medium text-foreground leading-tight">{submittedJobData.complaint}</p>
              </div>

              <div className="flex justify-between items-center py-2 border-y border-dashed border-border/80">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Estimated Amount</span>
                <span className="text-base font-black font-mono text-foreground">₹{Number(submittedJobData.estimatedAmount).toFixed(2)}</span>
              </div>

              <div className="text-[7.5px] leading-[1.25] text-muted-foreground pt-1 text-justify">
                <strong>Terms:</strong> Delivery date may vary based on spare availability. Estimate is subject to final testing. Minimum checking charge applies. Goods not collected within 30 days are subject to shop disposal policy.
              </div>
            </div>
          )}

          <DialogFooter className="sm:justify-between mt-4 print-hidden gap-2">
            <Button variant="outline" size="sm" onClick={handleCloseModalAndNavigate} className="text-xs">
              Close & View Jobs
            </Button>
            <Button onClick={handlePrintModal} className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5" /> Print Receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="sm:max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-black uppercase text-destructive flex items-center gap-2">
              <Trash2 className="w-4 h-4" />
              <span>Delete Service Job #{watch("billNumber")}</span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <p className="text-muted-foreground leading-relaxed">
              Are you sure you want to permanently delete this service job?
            </p>
            <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-xl space-y-1">
              <p className="font-bold text-foreground">
                Customer: <span className="font-normal">{watch("customerName")} ({watch("mobileNumber")})</span>
              </p>
              <p className="font-bold text-foreground">
                Device: <span className="font-normal">{watch("brand")} {watch("model")}</span>
              </p>
              <p className="text-[11px] text-destructive font-semibold pt-1">
                Warning: This will also remove the associated payment and warranty records. This action cannot be undone.
              </p>
            </div>
          </div>
          <DialogFooter className="flex flex-row justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={deleteJobMutation.isPending}
              onClick={() => setIsDeleteDialogOpen(false)}
              className="text-xs font-semibold rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={deleteJobMutation.isPending}
              onClick={handleDeleteJob}
              className="text-xs font-bold gap-1.5 rounded-xl shadow-xs"
            >
              {deleteJobMutation.isPending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Yes, Delete Job</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}