import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Info } from "lucide-react";

export default function Settings() {
  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight font-display">Settings</h2>
        <p className="text-xs text-muted-foreground mt-1">Manage your account settings.</p>
      </div>

      <Card>
        <CardHeader className="py-3 px-4">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-blue-600" />
            <div>
              <CardTitle className="text-sm">Cost Settings & Password</CardTitle>
              <CardDescription className="text-xs">Moved to Integrations page</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              <strong>Cost Settings:</strong> Go to <span className="font-medium">Integrations</span> page to manage shipping costs, COGS fallback values, and ad spend settings.
            </p>
            <p className="text-muted-foreground">
              <strong>Password:</strong> Click on your avatar in the top-right corner to change your password.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
