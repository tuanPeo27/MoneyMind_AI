using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;
namespace backend.Helpers;
/// <summary>
/// Bank account number / e-wallet number rules. Spaces and dashes are ignored and removed when storing.
/// Letters and digits only (some banks and wallets use letters), 6-30 characters. Empty means "not set".
/// </summary>
public static partial class AccountNumberRules
{
    public const int MaxLength = 30;
    [GeneratedRegex(@"[\s\-.]")] private static partial Regex Separators();
    [GeneratedRegex(@"^[0-9A-Za-z]{6,30}$")] private static partial Regex Valid();
    /// <summary>Canonical form to store (null when empty). Throws nothing; check <see cref="IsValid"/> first.</summary>
    public static string? Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        return Separators().Replace(value.Trim(), string.Empty).ToUpperInvariant();
    }
    public static bool IsValid(string? value) =>
        Normalize(value) is not { } compact || Valid().IsMatch(compact);
}
/// <summary>Empty is allowed (the number is optional); anything else must pass <see cref="AccountNumberRules"/>.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Parameter | AttributeTargets.Field)]
public sealed class ValidAccountNumberAttribute : ValidationAttribute
{
    public ValidAccountNumberAttribute() : base("Số tài khoản không hợp lệ. Chỉ gồm chữ và số, từ 6 đến 30 ký tự.") { }
    public override bool IsValid(object? value) => value is null || value is string s && AccountNumberRules.IsValid(s);
}