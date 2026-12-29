package defaults

import "testing"

func TestOwnership(t *testing.T) {
	const path = `C:\Program Files\Rasad Task Manager\Rasad.exe`
	if !IsRasad(`"C:\PROGRAM FILES\Rasad Task Manager\Rasad.exe" --open-rasad`, path) {
		t.Fatal("expected installation not recognized")
	}
	for _, other := range []string{"", path, Command(path) + " extra", Command(`D:\Rasad.exe`), Command(path + ".old")} {
		if IsRasad(other, path) {
			t.Fatal("must not change someone else's replacement")
		}
	}
}
