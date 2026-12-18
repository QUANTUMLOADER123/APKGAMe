import brut.androlib.src.SmaliBuilder;
import brut.directory.ExtFile;
import java.io.File;
import java.lang.reflect.Constructor;
import java.lang.reflect.Method;

public class BuildDex {
    public static void main(String[] args) throws Exception {
        if (args.length != 3) {
            System.err.println("usage: BuildDex <smaliDir> <out.dex> <apiLevel>");
            System.exit(2);
        }
        Constructor<?> ctor = SmaliBuilder.class.getDeclaredConstructor(ExtFile.class, File.class, int.class);
        ctor.setAccessible(true);
        SmaliBuilder builder = (SmaliBuilder) ctor.newInstance(new ExtFile(new File(args[0])), new File(args[1]), Integer.parseInt(args[2]));
        Method build = SmaliBuilder.class.getDeclaredMethod("build");
        build.setAccessible(true);
        Object r = build.invoke(builder);
        System.out.println("dex written: " + args[1] + " result=" + r);
    }
}
