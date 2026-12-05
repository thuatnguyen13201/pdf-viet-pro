import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Địa chỉ email không hợp lệ."),
  password: z.string().min(1, "Vui lòng nhập mật khẩu."),
});

export const registerSchema = z.object({
  full_name: z.string().min(2, "Họ và tên phải có ít nhất 2 ký tự.").max(150),
  email: z.string().email("Địa chỉ email không hợp lệ."),
  password: z
    .string()
    .min(8, "Mật khẩu phải có tối thiểu 8 ký tự.")
    .max(128, "Mật khẩu tối đa 128 ký tự."),
});

export type LoginFormValues = z.infer<typeof loginSchema>;
export type RegisterFormValues = z.infer<typeof registerSchema>;
